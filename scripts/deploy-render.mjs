import { execFile } from "node:child_process";
import { appendFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const repository = "Emmanuel-Torres/Checkers";
const imagePattern = /^ghcr\.io\/emmanuel-torres\/checkers@sha256:[a-f0-9]{64}$/;

async function readJson(url, token) {
  const host = new URL(url).host;
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  }).catch(() => { throw new Error(`${host} request failed or timed out`); });
  if (!response.ok) throw new Error(`${host} returned ${response.status}`);
  return response.json().catch(() => { throw new Error(`Invalid response from ${host}`); });
}

async function createDeploy(env) {
  const { stdout } = await run(join(env.RUNNER_TEMP, "render"), [
    "deploys", "create", env.RENDER_SERVICE_ID, "--image", env.VERIFIED_IMAGE,
    "--wait", "--confirm", "--output", "json",
  ], {
    timeout: 12 * 60 * 1000,
    killSignal: "SIGKILL",
    env: {
      HOME: env.HOME, PATH: env.PATH, CI: "true",
      RENDER_API_KEY: env.RENDER_API_KEY,
      RENDER_CLI_DISABLE_ANALYTICS: "true", RENDER_CLI_DISABLE_UPDATE_NOTIFIER: "true",
    },
  });
  return JSON.parse(stdout);
}

async function checkSite(url) {
  const work = mkdtempSync(join(tmpdir(), "checkers-hosted-"));
  // Keep both API tokens out of the client tests and their subprocesses.
  const env = { HOME: process.env.HOME, PATH: process.env.PATH, CI: "true" };
  try {
    await run(process.execPath, ["scripts/check-http.mjs", url], { env, timeout: 90000 });
    await run("bash", ["scripts/check-live.sh", work], {
      env: { ...env, VITE_TEST_HUB: `${url}/hubs/checkers` }, timeout: 90000,
    });
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

export async function deploy(env, { read = readJson, create = createDeploy, check = checkSite } = {}) {
  const { RENDER_SERVICE_ID: service, VERIFIED_IMAGE: image, GITHUB_SHA: sha } = env;
  if (env.GITHUB_EVENT_NAME !== "push" || env.GITHUB_REF !== "refs/heads/main" ||
      env.GITHUB_REPOSITORY !== repository || env.RENDER_DEPLOYS_ENABLED !== "true") {
    return "Skipped deployment (paused or untrusted event)";
  }
  if (!imagePattern.test(image) || !/^[a-f0-9]{40}$/.test(sha)) throw new Error("Invalid release identity");
  if (!/^srv-[a-z0-9]+$/.test(service) || !env.RENDER_API_KEY || !env.GH_TOKEN) {
    throw new Error("Missing deployment configuration");
  }
  const render = path => read(`https://api.render.com/v1/services/${service}${path}`, env.RENDER_API_KEY);
  const target = await render("");
  const details = target.serviceDetails;
  if (target.id !== service || target.type !== "web_service" || !imagePattern.test(target.imagePath) ||
      details?.plan !== "free" || details.runtime !== "image" || details.numInstances !== 1 ||
      details.healthCheckPath !== "/healthz" || !/^https:\/\/[a-z0-9-]+\.onrender\.com$/.test(details.url)) {
    throw new Error("Expected the single Free Checkers image service with /healthz");
  }

  // Recheck main after waiting for the service's deployment concurrency group.
  const head = await read(`https://api.github.com/repos/${repository}/git/ref/heads/main`, env.GH_TOKEN);
  if (!/^[a-f0-9]{40}$/.test(head.object?.sha)) throw new Error("Cannot confirm main revision");
  if (head.object.sha !== sha) return `Skipped superseded commit ${sha}`;

  let stage = "Render CLI";
  let id;
  try {
    const result = await create(env);
    if (!/^dep-[a-z0-9]+$/.test(result.id)) throw new Error();
    id = result.id;
    if (result.status !== "live") throw new Error();
    stage = "live image confirmation";
    const confirm = async () => {
      const current = await render(`/deploys/${id}`);
      const digest = image.split("@")[1];
      if (current.id !== id || current.status !== "live" || current.buildId ||
          current.image?.ref !== image || current.image.registryCredential ||
          ![digest, digest.slice(7)].includes(current.image.sha)) throw new Error();
    };
    await confirm();
    stage = "hosted HTTP and SignalR checks";
    await check(details.url);
    stage = "final live image confirmation";
    await confirm();
    return `Live ${id} at ${details.url} · HTTP and SignalR passed`;
  } catch {
    // CLI and test errors can contain service data. Report only the failed stage.
    throw new Error(`${stage} failed or timed out (deploy ${id ?? "unconfirmed"})`);
  }
}

if (import.meta.main) {
  const env = process.env;
  let result;
  try {
    result = await deploy(env);
  } catch (error) {
    result = `Deployment failed: ${error.message}`;
    process.exitCode = 1;
  }
  const image = imagePattern.test(env.VERIFIED_IMAGE) ? env.VERIFIED_IMAGE : "invalid or missing";
  const summary = `Commit \`${env.GITHUB_SHA}\` · Image \`${image}\`\n\n${result}\n`;
  console.log(summary);
  appendFileSync(env.GITHUB_STEP_SUMMARY, summary);
}
