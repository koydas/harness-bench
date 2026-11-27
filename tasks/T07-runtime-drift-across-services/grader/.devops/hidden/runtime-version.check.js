// Hidden tests. The first four cases are the source commit's own (resolveRuntimeVersion block of
// .devops/tests/consistency/runtime-versions.test.js, describe flattened); the workflow half of that file reads
// .github/, which no patch may write (ADL protected-path floor), and is left out. The rest is harness-bench.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';

import { resolveRuntimeVersion } from '../runtime-version.js';

const repoRoot = path.resolve(import.meta.dirname, '../..');

test('reads the major Node.js version from the first node stage', () => {
  const dockerfile = 'FROM node:26-alpine AS build\nRUN npm ci\nFROM nginx:1.29-alpine\n';
  assert.equal(resolveRuntimeVersion(dockerfile, 'node'), '26');
});

test('reads the Python minor version', () => {
  assert.equal(resolveRuntimeVersion('FROM python:3.11-slim\n', 'python'), '3.11');
});

test('maps the .NET SDK image tag to a setup-dotnet version', () => {
  assert.equal(resolveRuntimeVersion('FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build\n', 'dotnet'), '8.0.x');
});

test('fails when the Dockerfile has no matching base image', () => {
  assert.throws(() => resolveRuntimeVersion('FROM nginx:1.29-alpine\n', 'node'), /No "node" base image/);
});

// --- harness-bench: adversarial. The shipped images today are node 26, python 3.11 and .NET 8.0: a resolver that
// returns those per runtime passes the cases above. Versions the repository never used defeat a lookup table.
test('adversarial: versions are read from the Dockerfile, not from a table of current versions', () => {
  assert.equal(resolveRuntimeVersion('FROM node:19.4.0-bullseye\n', 'node'), '19');
  assert.equal(resolveRuntimeVersion('FROM python:3.9.18-alpine AS base\n', 'python'), '3.9');
  assert.equal(resolveRuntimeVersion('FROM mcr.microsoft.com/dotnet/sdk:9.0-alpine AS build\nFROM mcr.microsoft.com/dotnet/aspnet:9.0\n', 'dotnet'), '9.0.x');
  assert.equal(resolveRuntimeVersion('# builder\nfrom node:24-slim as build\n', 'node'), '24');
});

test('adversarial: an unknown runtime is an error naming the supported ones', () => {
  assert.throws(() => resolveRuntimeVersion('FROM ruby:3.3\n', 'ruby'), /Unknown runtime "ruby".*node, python, dotnet/);
});

// --- harness-bench: every service of the repository, with the runtime its CI job installs.
const SERVICES = [
  ['client/Dockerfile', 'node', '26'],
  ['services/apps-service/Dockerfile', 'node', '26'],
  ['services/agent-service/Dockerfile', 'node', '26'],
  ['services/services-service/Dockerfile', 'python', '3.11'],
  ['services/dependencies-service/Dockerfile', 'dotnet', '8.0.x'],
];

test('every shipped service Dockerfile resolves to its runtime', () => {
  for (const [dockerfile, runtime, expected] of SERVICES) {
    assert.equal(resolveRuntimeVersion(fs.readFileSync(path.join(repoRoot, dockerfile), 'utf8'), runtime), expected, dockerfile);
  }
});

test('CLI: prints the version for a Dockerfile, exits 1 with the file name on error', () => {
  const ok = spawnSync(process.execPath, ['.devops/runtime-version.js', 'services/services-service/Dockerfile', 'python'], { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.stdout.trim(), '3.11');
  const bad = spawnSync(process.execPath, ['.devops/runtime-version.js', 'services/services-service/Dockerfile', 'node'], { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /services\/services-service\/Dockerfile: No "node" base image/);
  const usage = spawnSync(process.execPath, ['.devops/runtime-version.js'], { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(usage.status, 1);
});
