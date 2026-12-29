package cn.ciye.words;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;

import org.json.JSONArray;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.BitSet;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TreeMap;
import java.util.zip.GZIPInputStream;

/** Offline dictionary, distinct from the user's writable study record.
 * Run search on a worker. Only the first search needs to unpack the asset.
 * Schema and index generator: tools/large_dict.py.
 */
final class Lexicon implements AutoCloseable {
    private static final String DB_NAME = "ciye-lexicon-1.db";
    private static final String COLUMNS = "SELECT word,meaning,ipa,lemma,rowid FROM entry ";
    private static final Object INSTALL = new Object();
    private final Context app;
    private volatile boolean closed;

    Lexicon(Context context) {
        app = context.getApplicationContext();
    }

    // A per-request read-only handle is closed by the search worker even when
    // the activity was destroyed during initial installation or a lookup.
    @Override public void close() { closed = true; }

    private File database() throws IOException {
        synchronized (INSTALL) {
            File dir = app.getNoBackupFilesDir();
            if (dir == null) throw new IOException("Missing app directory");
            File db = new File(dir, DB_NAME);
            if (db.isFile()) return db;
            File pending = new File(dir, DB_NAME + ".pending");
            try {
                try (InputStream asset = app.getAssets().open("large.pack");
                     GZIPInputStream in = new GZIPInputStream(asset, 65536);
                     FileOutputStream out = new FileOutputStream(pending)) {
                    byte[] buffer = new byte[65536];
                    int n;
                    while ((n = in.read(buffer)) != -1) {
                        if (closed) throw new IOException("Closed");
                        out.write(buffer, 0, n);
                    }
                    out.getFD().sync();
                }
                if (!pending.renameTo(db)) throw new IOException("Dictionary install failed");
            } finally {
                if (pending.isFile()) pending.delete();
            }
            return db;
        }
    }

    synchronized String search(String query, int limit) throws IOException {
        if (closed || query == null || query.length() > 180 || limit < 1) return "[]";
        String text = Normalizer.normalize(query, Normalizer.Form.NFKC).trim()
            .replace('’', '\'').replace('‘', '\'').replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
        if (text.isEmpty() || text.length() > 90) return "[]";
        limit = Math.min(200, limit);
        JSONArray result = new JSONArray();
        try (SQLiteDatabase db = SQLiteDatabase.openDatabase(database().getAbsolutePath(), null,
                SQLiteDatabase.OPEN_READONLY | SQLiteDatabase.NO_LOCALIZED_COLLATORS)) {
            Set<Character> chars = new LinkedHashSet<>();
            for (int i = 0; i < text.length(); i++) {
                char c = text.charAt(i);
                if (c >= '\u4e00' && c <= '\u9fff') chars.add(c);
            }
            if (chars.isEmpty()) english(db, text, limit, result);
            else chinese(db, text, chars, limit, result);
        }
        return result.toString();
    }

    private static JSONArray item(Cursor row) {
        return new JSONArray().put(row.getString(0)).put(row.getString(1))
            .put(row.isNull(2) ? "" : row.getString(2)).put(row.isNull(3) ? "" : row.getString(3));
    }

    private static void english(SQLiteDatabase db, String query, int limit, JSONArray result) {
        String lemma = null;
        try (Cursor row = db.rawQuery(COLUMNS + "WHERE word=?", new String[]{query})) {
            if (row.moveToFirst()) {
                result.put(item(row));
                lemma = row.getString(3);
            }
        }
        if (result.length() == 0) {
            try (Cursor row = db.rawQuery("SELECT lemma FROM form WHERE word=?", new String[]{query})) {
                if (row.moveToFirst()) lemma = row.getString(0);
            }
        }
        if (lemma != null && result.length() < limit) {
            try (Cursor row = db.rawQuery(COLUMNS + "WHERE word=?", new String[]{lemma})) {
                if (row.moveToFirst()) result.put(item(row));
            }
        }
        if (result.length() >= limit) return;
        // Limit the commonness sort to the covering index. Table lookups are
        // only needed for the requested number of matching prefix entries.
        String range = "WHERE rowid IN (SELECT rowid FROM entry INDEXED BY en "
            + "WHERE word>? AND word<? ORDER BY rowid LIMIT ?) ORDER BY rowid";
        try (Cursor row = db.rawQuery(COLUMNS + range,
                new String[]{query, query + "\uffff", String.valueOf(limit)})) {
            while (result.length() < limit && row.moveToNext()) {
                if (!row.getString(0).equalsIgnoreCase(lemma)) result.put(item(row));
            }
        }
        if (result.length() == 0 && query.matches("[a-z]{4,24}")) {
            suggest(db, query, Math.min(limit, 8), result);
        }
    }

    private static String marks(int count) {
        return String.join(",", Collections.nCopies(count, "?"));
    }

    // Single deletions, insertions, substitutions and adjacent transpositions.
    // Use bounded batches of indexed probes rather than scanning all words.
    private static void suggest(SQLiteDatabase db, String q, int limit, JSONArray result) {
        Set<String> candidates = new LinkedHashSet<>();
        for (int i = 0; i <= q.length(); i++) {
            String left = q.substring(0, i), right = q.substring(i);
            if (!right.isEmpty()) candidates.add(left + right.substring(1));
            if (right.length() >= 2) candidates.add(left + right.charAt(1) + right.charAt(0) + right.substring(2));
            for (char c = 'a'; c <= 'z'; c++) {
                candidates.add(left + c + right);
                if (!right.isEmpty()) candidates.add(left + c + right.substring(1));
            }
        }
        List<String> words = new ArrayList<>(candidates);
        TreeMap<Integer,JSONArray> matches = new TreeMap<>();
        for (int i = 0; i < words.size(); i += 400) {
            String[] part = words.subList(i, Math.min(i + 400, words.size())).toArray(new String[0]);
            try (Cursor row = db.rawQuery(COLUMNS + "WHERE word IN (" + marks(part.length) + ")", part)) {
                while (row.moveToNext()) matches.put(row.getInt(4), item(row));
            }
        }
        for (JSONArray match : matches.values()) {
            result.put(match);
            if (result.length() >= limit) break;
        }
    }

    private static void chinese(SQLiteDatabase db, String query, Set<Character> chars, int limit, JSONArray result) {
        BitSet candidates = null;
        for (char c : chars) {
            BitSet hit = new BitSet();
            try (Cursor row = db.rawQuery("SELECT posting FROM han WHERE code=?", new String[]{String.valueOf((int)c)})) {
                if (!row.moveToFirst()) return;
                int at = 0, shift = 0, value = 0;
                for (byte b : row.getBlob(0)) {
                    value |= (b & 127) << shift;
                    if (b < 0) shift += 7;
                    else {
                        at += value;
                        hit.set(at);
                        shift = value = 0;
                    }
                }
            }
            if (candidates == null) candidates = hit;
            else candidates.and(hit);
            if (candidates.isEmpty()) return;
        }
        if (candidates == null) return;
        // The intersection is a superset: verify adjacency and character order.
        // Prefer a full gloss match to a substring among the first results.
        List<JSONArray> partial = new ArrayList<>();
        int at = candidates.nextSetBit(1);
        while (at >= 0 && result.length() + partial.size() < Math.max(120, limit)) {
            List<String> ids = new ArrayList<>();
            while (at >= 0 && ids.size() < 160) {
                ids.add(Integer.toString(at));
                at = candidates.nextSetBit(at + 1);
            }
            try (Cursor row = db.rawQuery(COLUMNS + "WHERE rowid IN (" + marks(ids.size()) + ") ORDER BY rowid",
                    ids.toArray(new String[0]))) {
                while (row.moveToNext()) {
                    String meaning = row.getString(1);
                    if (!meaning.contains(query)) continue;
                    boolean exact = false;
                    for (String part : meaning.split("[；、]")) {
                        if (part.equals(query) || part.endsWith(". " + query)) {
                            exact = true;
                            break;
                        }
                    }
                    if (exact) result.put(item(row));
                    else partial.add(item(row));
                    if (result.length() >= limit) return;
                }
            }
        }
        for (JSONArray match : partial) {
            if (result.length() >= limit) break;
            result.put(match);
        }
    }
}
