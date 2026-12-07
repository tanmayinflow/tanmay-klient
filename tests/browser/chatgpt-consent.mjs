import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";

// The real browser must send its HTTPS Origin and CSRF cookie on a native form submission.
export async function checkChatGptConsent(browser, worker, env, email) {
  const origin = "https://practice.example.test";
  const callback = "https://chatgpt.com/connector_platform_oauth_redirect";
  const clientId = "https://chatgpt.com/oauth/client.json";
  const resource = origin + "/api/mcp";
  const verifier = randomBytes(32).toString("base64url");
  const state = randomBytes(16).toString("hex");
  const params = new URLSearchParams({
    client_id: clientId, response_type: "code", redirect_uri: callback, state, resource,
    scope: "mcp offline_access", code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
  });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const previousFetch = globalThis.fetch;
  let submitted;
  try {
    globalThis.fetch = async (input) => {
      assert.equal(String(input), clientId);
      return Response.json({ client_id: clientId, redirect_uris: [callback], grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"], token_endpoint_auth_methods_supported: ["none"] });
    };
    await page.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin || url.pathname !== "/api/ai/oauth/authorize") return route.abort();
      const headers = new Headers(await request.allHeaders());
      headers.set("cf-access-authenticated-user-email", email);
      const response = await worker.fetch(new Request(url, { method: request.method(), headers, body: request.postData() }), env);
      if (request.method() === "POST") {
        submitted = { origin: headers.get("origin"), cookies: headers.get("cookie"), response };
        // Terminate locally so a test code never leaves the fixture.
        return route.fulfill({ contentType: "text/plain", body: "Fixture callback" });
      }
      return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: await response.text() });
    });
    await page.goto(origin + "/api/ai/oauth/authorize?" + params);
    const notebook = page.locator("select[name=room_zapisnik]");
    assert.equal(await notebook.inputValue(), "none");
    await notebook.selectOption("read");
    await page.getByRole("button", { name: "Povolit vybraný přístup" }).tap();
    await page.getByText("Fixture callback").waitFor();
    assert.equal(submitted.origin, origin, "the native form sends its HTTPS Origin");
    assert.ok(submitted.cookies?.includes("__Host-tanmay-chatgpt-consent="), "the browser sent its CSRF cookie");
    assert.equal(submitted.response.status, 303, "native consent grants the connection");
    assert.equal(submitted.response.headers.get("referrer-policy"), "no-referrer");
    const location = new URL(submitted.response.headers.get("location"));
    assert.equal(location.origin + location.pathname, callback);
    assert.equal(location.searchParams.get("state"), state);
    assert.equal(location.searchParams.get("iss"), origin);
    const token = await worker.fetch(new Request(resource + "?oauth=token", { method: "POST",
      body: new URLSearchParams({ client_id: clientId, grant_type: "authorization_code", code: location.searchParams.get("code"),
        resource, redirect_uri: callback, code_verifier: verifier }),
    }), env);
    assert.equal(token.status, 200, "the code approved in Chromium can be exchanged");
  } finally {
    globalThis.fetch = previousFetch;
    await context.close();
  }
}
