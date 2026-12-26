import { appendFileSync } from 'node:fs';

const API_ROOT = 'https://api.github.com';

export function parseRepoSlug(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value)) {
    throw new Error('Repository must use the exact owner/repository format.');
  }
  const [owner, repo] = value.split('/');
  if (owner === '.' || owner === '..' || repo === '.' || repo === '..') {
    throw new Error('Invalid repository name.');
  }
  return { owner, repo, fullName: `${owner}/${repo}` };
}

export function validateBranchName(value) {
  if (typeof value !== 'string' || value.length > 100 || !/^contrib\/[A-Za-z0-9][A-Za-z0-9._/-]*$/.test(value)) {
    throw new Error('Branch must start with contrib/ and contain only letters, numbers, dots, underscores, hyphens, and slashes.');
  }
  if (value.includes('..') || value.includes('//') || value.endsWith('/') || value.endsWith('.') || value.includes('@{')) {
    throw new Error('Branch name contains a sequence Git does not allow.');
  }
  if (value.split('/').some((part) => part.endsWith('.lock'))) {
    throw new Error('Branch name cannot contain a .lock path component.');
  }
  return value;
}

export function parseOptionalIssue(value) {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  if (!Number.isSafeInteger(parsed) || parsed < 1) throw new Error('Issue number must be a positive integer.');
  return parsed;
}

export async function githubRequest(path, { token, method = 'GET', body } = {}) {
  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'Vikbg-OpenSource-Hub'
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const response = await fetch(`${API_ROOT}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const raw = await response.text();
  let data = null;
  try { data = raw ? JSON.parse(raw) : null; } catch { data = { message: raw.slice(0, 1000) }; }
  if (!response.ok) {
    const detail = data?.message || `HTTP ${response.status}`;
    throw new Error(`GitHub API ${method} ${path} failed (${response.status}): ${detail}`);
  }
  return data;
}

export function writeOutputs(values) {
  const outputPath = process.env.GITHUB_OUTPUT;
  if (!outputPath) return;
  for (const [key, value] of Object.entries(values)) {
    const safe = String(value ?? '').replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
    appendFileSync(outputPath, `${key}=${safe}\n`);
  }
}

export function requiredEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
