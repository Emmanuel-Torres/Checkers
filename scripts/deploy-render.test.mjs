import assert from "node:assert/strict";
import test from "node:test";
import { deploy } from "./deploy-render.mjs";

const digest = "sha256:" + "a".repeat(64);
const image = "ghcr.io/emmanuel-torres/checkers@" + digest;
const url = "https://checkers-test.onrender.com";
const serviceUrl = "https://api.render.com/v1/services/srv-test";
const mainUrl = "https://api.github.com/repos/Emmanuel-Torres/Checkers/git/ref/heads/main";

function setup() {
  const env = {
    GITHUB_REPOSITORY: "Emmanuel-Torres/Checkers", GITHUB_EVENT_NAME: "push",
    GITHUB_REF: "refs/heads/main", GITHUB_SHA: "b".repeat(40), GH_TOKEN: "github-test",
    VERIFIED_IMAGE: image, RENDER_SERVICE_ID: "srv-test", RENDER_DEPLOYS_ENABLED: "true",
    RENDER_API_KEY: "render-test",
  };
  const target = {
    id: "srv-test", type: "web_service", imagePath: image.replace(digest, "sha256:" + "c".repeat(64)),
    serviceDetails: { plan: "free", runtime: "image", numInstances: 1, healthCheckPath: "/healthz", url },
  };
  const head = { object: { sha: env.GITHUB_SHA } };
  const current = { id: "dep-test", status: "live", image: { ref: image, sha: digest } };
  const calls = [];
  const api = {
    read: async (path, token) => {
      calls.push(path);
      if (path === mainUrl) {
        assert.equal(token, "github-test");
        return head;
      }
      assert.equal(token, "render-test");
      if (path === serviceUrl) return target;
      assert.equal(path, serviceUrl + "/deploys/dep-test");
      return current;
    },
    create: async input => {
      calls.push("create");
      assert.equal(input.VERIFIED_IMAGE, image);
      assert.equal(input.RENDER_SERVICE_ID, "srv-test");
      return { id: "dep-test", status: "live" };
    },
    check: async site => { calls.push(site); },
  };
  return { env, head, target, current, calls, api, run: () => deploy(env, api) };
}

test("deploys the verified digest once and checks live identity around hosted tests", async () => {
  const { run, calls } = setup();
  assert.match(await run(), /^Live dep-test at https:\/\/checkers-test\.onrender\.com/);
  const status = serviceUrl + "/deploys/dep-test";
  assert.deepEqual(calls, [serviceUrl, mainUrl, "create", status, url, status]);
});

test("paused, pull request, fork and non-main events make no requests", async () => {
  for (const change of [
    { RENDER_DEPLOYS_ENABLED: "false" }, { RENDER_DEPLOYS_ENABLED: undefined },
    { GITHUB_EVENT_NAME: "pull_request" }, { GITHUB_REPOSITORY: "fork/Checkers" },
    { GITHUB_REF: "refs/heads/dev" },
  ]) {
    const { env, run, calls } = setup();
    Object.assign(env, change);
    assert.match(await run(), /^Skipped/);
    assert.deepEqual(calls, []);
  }
});

test("refuses missing credentials, invalid revisions, tags and foreign packages", async () => {
  for (const change of [
    { GH_TOKEN: "" }, { RENDER_API_KEY: "" }, { RENDER_SERVICE_ID: "srv-test/other" },
    { GITHUB_SHA: "bad" }, { VERIFIED_IMAGE: "" }, { VERIFIED_IMAGE: image.slice(0, -1) },
    { VERIFIED_IMAGE: image.replace("@" + digest, ":latest") },
    { VERIFIED_IMAGE: image.replace("emmanuel-torres", "someone") },
  ]) {
    const { env, run, calls } = setup();
    Object.assign(env, change);
    await assert.rejects(run(), /Invalid release|Missing deployment/);
    assert.deepEqual(calls, []);
  }
});

test("rejects an unexpected service before submitting a deploy", async () => {
  for (const change of [
    { plan: "starter" }, { runtime: "docker" }, { numInstances: 2 },
    { healthCheckPath: "/" }, { url: url + ".example.com" },
  ]) {
    const { target, run, calls } = setup();
    Object.assign(target.serviceDetails, change);
    await assert.rejects(run(), /Expected the single Free/);
    assert.deepEqual(calls, [serviceUrl]);
  }
});

test("skips superseded commits and fails if main cannot be confirmed", async () => {
  const { head, calls, run } = setup();
  head.object.sha = "d".repeat(40);
  assert.match(await run(), /^Skipped superseded/);
  head.object.sha = "";
  await assert.rejects(run(), /Cannot confirm main/);
  assert.deepEqual(calls, [serviceUrl, mainUrl, serviceUrl, mainUrl]);
});

test("a failed pull, timeout or deactivated CLI result cannot report success", async () => {
  for (const result of ["update_failed", "deactivated", "timeout"]) {
    const { api, run, calls } = setup();
    api.create = async () => {
      if (result === "timeout") throw new Error("timeout with sensitive details");
      return { id: "dep-test", status: result };
    };
    await assert.rejects(run(), /^Error: Render CLI failed or timed out \(deploy (dep-test|unconfirmed)\)$/);
    assert.ok(!calls.includes(url));
  }
});

test("requires the same live deployment, exact image and anonymous pull without a build", async () => {
  for (const change of [
    { status: "deactivated" }, { id: "dep-other" }, { buildId: "bld-test" }, { image: null },
    { image: { ref: image, sha: "c".repeat(64) } }, { image: { ref: "other", sha: digest } },
    { image: { ref: image, sha: digest, registryCredential: "unexpected" } },
  ]) {
    const { current, run, calls } = setup();
    Object.assign(current, change);
    await assert.rejects(run(), /live image confirmation failed/);
    assert.ok(!calls.includes(url));
  }
});

test("fails if the site is unhealthy or the deploy changes during hosted checks", async () => {
  const { api, run, current } = setup();
  current.image.sha = digest.slice(7);
  api.check = async () => { throw new Error("sensitive session data"); };
  await assert.rejects(run(), /^Error: hosted HTTP and SignalR checks failed or timed out \(deploy dep-test\)$/);
  api.check = async () => { current.status = "deactivated"; };
  await assert.rejects(run(), /final live image confirmation failed/);
});
