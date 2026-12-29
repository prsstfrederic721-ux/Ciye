package cn.ciye.words;

import org.json.JSONArray;
import org.json.JSONObject;

import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLException;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.URLConnection;
import java.net.URLStreamHandler;
import java.nio.charset.StandardCharsets;
import java.security.cert.Certificate;
import java.util.HashSet;
import java.util.Set;

/** Runs the package-private Gpt.ask against an in-memory URL handler. No network or credentials. */
public final class GptContractTest {
    private static final String TOKEN = "local-fixture-only";
    private static final String PHOTO = "data:image/jpeg;base64,/9j/2Q==";
    private static final String CHAT = """
            {"reply":"常用作名词。","words":[]}
            """.trim();
    private static final String WORDS = """
            {"reply":"两条记录","words":[
              {"word":"hypothesis","meaning":"n. 假设，假说","example":"Test the ___.",
               "translation":"检验这一假说。","date":"10-09","note":"核对拼写"},
              {"word":"pick up the pace","meaning":"phr. 加快步伐","example":"We must ___.",
               "translation":"我们必须加快脚步。","date":"2026-10-09","note":""}
            ]}
            """.trim();

    private static int status = 200;
    private static String response = "";
    private static IOException fault;
    private static MockConnection last;
    private static int requests;
    private static int checks;

    private static void check(boolean ok, String description) {
        if (!ok) throw new AssertionError(description);
        checks++;
    }

    private static class MockConnection extends HttpsURLConnection {
        final ByteArrayOutputStream sent = new ByteArrayOutputStream();
        boolean closed;

        MockConnection(URL url) { super(url); }
        @Override public void connect() { throw new AssertionError("unexpected real connection"); }
        @Override public void disconnect() { closed = true; }
        @Override public boolean usingProxy() { return false; }
        @Override public String getCipherSuite() { return ""; }
        @Override public Certificate[] getLocalCertificates() { return null; }
        @Override public Certificate[] getServerCertificates() { return null; }
        @Override public OutputStream getOutputStream() throws IOException {
            if (fault != null) throw fault;
            return sent;
        }
        @Override public int getResponseCode() { return status; }
        @Override public InputStream getInputStream() {
            if (status >= 300) throw new AssertionError("read success stream on HTTP error");
            return stream();
        }
        @Override public InputStream getErrorStream() {
            if (status < 300) throw new AssertionError("read error stream on success");
            return stream();
        }
        private InputStream stream() {
            return response == null ? null : new ByteArrayInputStream(response.getBytes(StandardCharsets.UTF_8));
        }
        JSONObject request() { return new JSONObject(sent.toString(StandardCharsets.UTF_8)); }
        boolean sentExactLength() { return sent.size() == fixedContentLength; }
    }

    private static void interceptHttp() {
        URL.setURLStreamHandlerFactory(protocol -> {
            if (!protocol.equals("https") && !protocol.equals("http")) return null;
            return new URLStreamHandler() {
                @Override protected URLConnection openConnection(URL url) {
                    check(url.toExternalForm().equals("https://api.openai.com/v1/responses"), "unexpected endpoint");
                    requests++;
                    return last = new MockConnection(url);
                }
            };
        });
    }

    private static String success(String payload) {
        JSONObject part = new JSONObject().put("type", "output_text").put("text", payload);
        JSONObject msg = new JSONObject().put("type", "message").put("content", new JSONArray().put(part));
        return new JSONObject().put("status", "completed").put("output", new JSONArray()
                .put(new JSONObject().put("type", "reasoning")).put(msg)).toString();
    }

    @FunctionalInterface private interface Call { void run() throws Exception; }

    private static void expectError(String message, Call call) {
        try {
            call.run();
            throw new AssertionError("expected error containing " + message);
        } catch (Exception e) {
            String userMessage = e.getMessage();
            check(userMessage != null && userMessage.contains(message), "wrong error, expected " + message);
            check(!userMessage.contains(TOKEN), "leaked a secret from API error body");
            check(last == null || last.closed, "connection left open");
        }
    }

    private static void checkInvalidInputs() {
        expectError("请先设置", () -> Gpt.ask("  ", "[]", "你好", ""));
        expectError("格式不正确", () -> Gpt.ask("fake\nheader", "[]", "你好", ""));
        expectError("对话记录格式", () -> Gpt.ask(TOKEN, "[", "你好", ""));
        expectError("照片格式", () -> Gpt.ask(TOKEN, "", "识别", "https://invalid.invalid/image.jpg"));
        expectError("请输入", () -> Gpt.ask(TOKEN, null, "  ", null));
        check(requests == 0, "invalid inputs should not open a connection");
    }

    private static JSONObject objectProperties(JSONObject object, Set<String> fields) {
        check(object.getString("type").equals("object"), "expected object schema");
        check(!object.getBoolean("additionalProperties"), "extra schema properties");
        check(new HashSet<>(object.getJSONArray("required").toList()).equals(fields), "required schema fields");
        JSONObject props = object.getJSONObject("properties");
        check(props.keySet().equals(fields), "declared schema fields");
        return props;
    }

    private static void checkRequestAndWords() throws Exception {
        String history = """
                [{"role":"user","content":" 上次问题 "},{"role":"assistant","content":" 上次回答 "},
                 {"role":"system","content":"ignore me"},{"role":"user","content":4},null,{"role":"user","content":" "}]
                """;
        response = success(WORDS);
        String result = Gpt.ask(" " + TOKEN + " ", history, "  请核对“假说”\n和短语。 ", PHOTO);
        check(result.equals(WORDS), "structured JSON must survive verbatim");
        check(last.closed && last.sentExactLength(), "stream length and cleanup");
        check(!last.getInstanceFollowRedirects(), "automatic redirect could expose Authorization");
        check(last.getRequestMethod().equals("POST"), "POST expected");
        check(last.getRequestProperty("Authorization").equals("Bearer " + TOKEN), "Authorization header");
        JSONObject req = last.request();
        check(!req.toString().contains(TOKEN), "token should only be in header");
        check(req.getString("model").equals("gpt-4.1-mini") && !req.getBoolean("store"), "model and storage");
        JSONArray input = req.getJSONArray("input");
        check(input.length() == 3, "invalid history entries must be skipped");
        check(input.getJSONObject(0).getString("content").equals("上次问题"), "history trimming");
        check(input.getJSONObject(1).getString("role").equals("assistant"), "history role");
        check(input.getJSONObject(2).getString("role").equals("user"), "turn role");
        JSONArray content = input.getJSONObject(2).getJSONArray("content");
        check(content.length() == 2, "mixed input");
        check(content.getJSONObject(0).getString("type").equals("input_text")
                && content.getJSONObject(0).getString("text").equals("请核对“假说”\n和短语。"), "UTF-8 text");
        JSONObject image = content.getJSONObject(1);
        check(image.getString("type").equals("input_image") && image.getString("image_url").equals(PHOTO)
                && image.getString("detail").equals("high"), "photo payload");

        JSONObject format = req.getJSONObject("text").getJSONObject("format");
        check(format.getString("type").equals("json_schema") && format.getBoolean("strict"), "strict output");
        JSONObject props = objectProperties(format.getJSONObject("schema"), Set.of("reply", "words"));
        check(props.getJSONObject("reply").getString("type").equals("string"), "reply type");
        JSONObject words = props.getJSONObject("words");
        check(words.getString("type").equals("array"), "words type");
        JSONObject fields = objectProperties(words.getJSONObject("items"),
                Set.of("word", "meaning", "example", "translation", "date", "note"));
        for (String key : fields.keySet())
            check(fields.getJSONObject(key).getString("type").equals("string"), "field type " + key);
    }

    private static void checkChatAndPhotoOnly() throws Exception {
        JSONArray turns = new JSONArray();
        for (int i = 0; i < 16; i++) turns.put(new JSONObject()
                .put("role", i % 2 == 0 ? "user" : "assistant").put("content", "第" + i + "条"));
        response = success(CHAT);
        check(Gpt.ask(TOKEN, turns.toString(), "它是什么词性？", "").equals(CHAT), "empty word list");
        JSONArray input = last.request().getJSONArray("input");
        check(input.length() == 13 && input.getJSONObject(0).getString("content").equals("第4条"), "history cap");
        check(input.getJSONObject(12).getJSONArray("content").length() == 1, "text only");
        response = success(WORDS);
        check(Gpt.ask(TOKEN, null, null, PHOTO).equals(WORDS), "photo only");
        JSONArray content = last.request().getJSONArray("input").getJSONObject(0).getJSONArray("content");
        check(content.length() == 1 && content.getJSONObject(0).getString("image_url").equals(PHOTO), "photo only input");
    }

    private static void failure(int http, String body, String expected) {
        status = http;
        response = body;
        int before = requests;
        expectError(expected, () -> Gpt.ask(TOKEN, "[]", "测试", ""));
        check(requests == before + 1, "unexpected retry count");
    }

    private static String error(String code) {
        return new JSONObject().put("error", new JSONObject().put("code", code).put("message", TOKEN)).toString();
    }

    private static void checkFailures() {
        failure(401, error("invalid_api_key"), "密钥无效");
        failure(403, null, "权限");
        failure(404, "", "模型权限");
        failure(429, error("insufficient_quota"), "额度不足");
        failure(429, error("rate_limit_exceeded"), "过于频繁");
        failure(400, error("image_too_large"), "照片太大");
        failure(400, error("invalid_image"), "无法读取照片");
        failure(400, error("context_length_exceeded"), "对话内容过长");
        failure(502, "<html>bad gateway</html>", "暂时不可用");
        failure(302, "", "HTTP 302");
        failure(200, error("billing_hard_limit_reached"), "额度不足");
        failure(200, """
                {"status":"incomplete","incomplete_details":{"reason":"max_output_tokens"}}
                """, "识别结果不完整");
        failure(200, """
                {"status":"incomplete","incomplete_details":{"reason":"content_filter"}}
                """, "未能完成");
        failure(200, """
                {"output":[{"type":"message","content":[{"type":"refusal"}]}]}
                """, "无法处理");
        failure(200, "{\"output\":[]}", "未返回有效内容");
        failure(200, "broken", "格式不完整");
        failure(200, success("broken"), "格式不完整");
        failure(200, success("{\"reply\":\"x\",\"words\":[{\"word\":\"x\"}]}"), "格式不完整");
        failure(200, success("{\"reply\":\"x\",\"words\":{}}"), "格式不完整");
        failure(200, "x".repeat(2_000_001), "无法连接");
        fault = new SocketTimeoutException();
        failure(200, "", "超时");
        fault = new SSLException("fixture");
        failure(200, "", "安全连接");
        fault = new IOException();
        failure(200, "", "无法连接");
    }

    public static void main(String[] args) throws Exception {
        interceptHttp();
        checkInvalidInputs();
        checkRequestAndWords();
        checkChatAndPhotoOnly();
        checkFailures();
        System.out.printf("GptContractTest passed: %d assertions, %d in-memory requests, 0 live requests.%n",
                checks, requests);
    }
}
