import assert from "node:assert/strict";

// Keep GitHub requests local while exercising the real callback and account creation.
const fetchOriginal = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.href === "https://github.com/login/oauth/access_token") {
    assert.equal(init?.method, "POST");
    const form = new URLSearchParams(init.body);
    assert.equal(form.get("code"), "github-fixture-code");
    assert.equal(form.get("client_id"), process.env.GITHUB_CLIENT_ID);
    assert.equal(form.get("client_secret"), process.env.GITHUB_CLIENT_SECRET);
    assert.equal(form.get("redirect_uri"), process.env.APP_ORIGIN + "/api/auth/github");
    return Promise.resolve(Response.json({ access_token: "github-fixture-token" }));
  }
  if (url.origin !== "https://api.github.com") return fetchOriginal(input, init);
  assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer github-fixture-token");
  if (url.pathname === "/user") return Promise.resolve(Response.json({ id: 31827, login: "github-fixture", name: "GitHub fixture user", email: null }));
  if (url.pathname === "/user/emails") return Promise.resolve(Response.json([{ email: "github-fixture@example.test", verified: true, primary: true }]));
  throw new Error("Unexpected GitHub OAuth path: " + url.pathname);
};
