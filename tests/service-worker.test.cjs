'use strict';

// Run with Node.js 18+: node --test tests/service-worker.test.cjs
// The worker runs unchanged in a VM. Network responses use the real app files;
// no HTTP server, browser, network access, or third-party packages are needed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const APP_DIR = path.resolve(__dirname, '../vklyuchenie');
const APP_URL = new URL('https://valsot.github.io/ukk_get/vklyuchenie/');
const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.mp3': 'audio/mpeg',
  '.webmanifest': 'application/manifest+json',
};

function createWorker() {
  let online = true;
  const listeners = new Map();
  const cacheStorage = new Map();
  const networkOverrides = new Map();

  function absoluteURL(input) {
    const url = new URL(typeof input === 'string' ? input : input.url, APP_URL);
    url.hash = '';
    return url.href;
  }

  class WorkerRequest extends Request {
    constructor(input, options) {
      super(input instanceof Request ? input : absoluteURL(input), options);
    }
  }

  async function networkFetch(input) {
    if (!online) throw new TypeError('Network is offline');
    const href = absoluteURL(input);
    if (networkOverrides.has(href)) return networkOverrides.get(href).clone();

    const url = new URL(href);
    if (url.origin !== APP_URL.origin || !url.pathname.startsWith(APP_URL.pathname)) {
      return new Response('Not found', { status: 404 });
    }
    const relative = decodeURIComponent(url.pathname.slice(APP_URL.pathname.length)) || 'index.html';
    const filename = path.resolve(APP_DIR, relative);
    if (!filename.startsWith(APP_DIR + path.sep) || !fs.existsSync(filename) || !fs.statSync(filename).isFile()) {
      return new Response('Not found', { status: 404 });
    }
    return new Response(fs.readFileSync(filename), {
      headers: { 'Content-Type': MIME_TYPES[path.extname(filename).toLowerCase()] || 'application/octet-stream' },
    });
  }

  function sameRequest(stored, requested, options) {
    const a = new URL(absoluteURL(stored));
    const b = new URL(absoluteURL(requested));
    if (options.ignoreSearch) {
      a.search = '';
      b.search = '';
    }
    return a.href === b.href;
  }

  class MemoryCache {
    constructor() {
      this.entries = new Map();
    }

    async match(request, options = {}) {
      if (request.method && request.method !== 'GET' && !options.ignoreMethod) return undefined;
      for (const [url, response] of this.entries) {
        if (sameRequest(url, request, options)) return response.clone();
      }
      return undefined;
    }

    async put(request, response) {
      if ((request.method && request.method !== 'GET') || response.status === 206) {
        throw new TypeError('Unsupported cache entry');
      }
      this.entries.set(absoluteURL(request), response.clone());
    }

    async addAll(requests) {
      const responses = await Promise.all(requests.map(networkFetch));
      if (responses.some((response) => !response.ok || response.status === 206)) {
        throw new TypeError('Precache request failed');
      }
      // Cache.addAll commits only after every request has succeeded.
      await Promise.all(requests.map((request, i) => this.put(request, responses[i])));
    }

    async delete(request, options = {}) {
      let deleted = false;
      for (const url of this.entries.keys()) {
        if (sameRequest(url, request, options)) deleted = this.entries.delete(url) || deleted;
      }
      return deleted;
    }

    async keys() {
      return [...this.entries.keys()].map((url) => new WorkerRequest(url));
    }
  }

  const caches = {
    async open(name) {
      if (!cacheStorage.has(name)) cacheStorage.set(name, new MemoryCache());
      return cacheStorage.get(name);
    },
    async keys() {
      return [...cacheStorage.keys()];
    },
    async delete(name) {
      return cacheStorage.delete(name);
    },
    async match(request, options = {}) {
      const names = options.cacheName === undefined ? [...cacheStorage.keys()] : [options.cacheName];
      for (const name of names) {
        const response = await cacheStorage.get(name)?.match(request, options);
        if (response) return response;
      }
      return undefined;
    },
  };

  const location = new URL('sw.js', APP_URL);
  const self = {
    location,
    registration: { scope: APP_URL.href },
    clients: { claim: async () => {} },
    skipWaiting: async () => {},
    addEventListener(type, listener) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(listener);
    },
  };
  const context = vm.createContext({
    self, location, caches, fetch: networkFetch, Request: WorkerRequest,
    Response, Headers, URL, console,
  });
  vm.runInContext(fs.readFileSync(path.join(APP_DIR, 'sw.js'), 'utf8'), context, { filename: 'sw.js' });

  async function dispatch(type, request) {
    const promises = [];
    let responsePromise;
    const event = {
      request,
      waitUntil(promise) { promises.push(Promise.resolve(promise)); },
      respondWith(promise) {
        assert.equal(responsePromise, undefined, 'respondWith may only be called once');
        responsePromise = Promise.resolve(promise);
        promises.push(responsePromise);
      },
    };
    for (const listener of listeners.get(type) || []) listener(event);
    let settled = 0;
    while (settled < promises.length) {
      const pending = promises.slice(settled);
      settled = promises.length;
      await Promise.all(pending);
    }
    // Let detached Cache API promises finish too. Tests check responses and
    // persisted contents, not a particular choice of await versus waitUntil.
    await new Promise(setImmediate);
    return responsePromise === undefined ? undefined : await responsePromise;
  }

  return {
    async install() {
      await dispatch('install');
      await dispatch('activate');
    },
    async request(relative, { navigate = false } = {}) {
      const request = new WorkerRequest(new URL(relative, APP_URL).href);
      // Node's Request constructor rejects mode "navigate"; browsers supply
      // this read-only value on FetchEvent.request for document navigations.
      if (navigate) Object.defineProperty(request, 'mode', { value: 'navigate' });
      const response = await dispatch('fetch', request);
      return response === undefined ? networkFetch(request) : response;
    },
    setOnline(value) { online = value; },
    setNetworkResponse(relative, response) {
      networkOverrides.set(new URL(relative, APP_URL).href, response);
    },
    async evict(relative) {
      for (const cache of cacheStorage.values()) await cache.delete(relative);
    },
  };
}

async function assertAppHTML(response, expected = fs.readFileSync(path.join(APP_DIR, 'index.html'), 'utf8')) {
  assert.equal(response.status, 200);
  assert.match(response.headers.get('Content-Type') || '', /^text\/html(?:;|$)/i);
  assert.equal(await response.text(), expected);
}

test('installation supports offline launch at both app entry URLs', async () => {
  const worker = createWorker();
  await worker.install();
  worker.setOnline(false);
  await assertAppHTML(await worker.request('./', { navigate: true }));
  await assertAppHTML(await worker.request('index.html?from=shortcut', { navigate: true }));
});

test('all bundled images, sounds, icons, inspection code and the manifest are available offline', async () => {
  const worker = createWorker();
  await worker.install();
  worker.setOnline(false);
  const resources = ['manifest.webmanifest', 'exterior.js', 'exterior.css'];
  function collect(directory) {
    for (const entry of fs.readdirSync(path.join(APP_DIR, directory), { withFileTypes: true })) {
      const file = `${directory}/${entry.name}`;
      if (entry.isDirectory()) collect(file);
      else if (/\.(?:jpe?g|webp|png|mp3)$/i.test(file)) resources.push(file);
    }
  }
  for (const directory of ['img', 'snd', 'icons']) collect(directory);
  for (const resource of resources) {
    const response = await worker.request(resource);
    assert.equal(response.status, 200, resource);
    assert.equal(response.headers.get('Content-Type'), MIME_TYPES[path.extname(resource).toLowerCase()], resource);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), fs.readFileSync(path.join(APP_DIR, resource)), resource);
  }
});

test('opening a JPEG as a document does not replace the offline app shell', async () => {
  const worker = createWorker();
  await worker.install();
  const photo = await worker.request('img/pult.jpg', { navigate: true });
  assert.equal(photo.headers.get('Content-Type'), 'image/jpeg');
  worker.setOnline(false);
  await assertAppHTML(await worker.request('./', { navigate: true }));
});

test('a cached JPEG can also be opened as a document while offline', async () => {
  const worker = createWorker();
  await worker.install();
  worker.setOnline(false);
  const response = await worker.request('img/pult.jpg', { navigate: true });
  assert.equal(response.headers.get('Content-Type'), 'image/jpeg');
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), fs.readFileSync(path.join(APP_DIR, 'img/pult.jpg')));
});

test('a successful non-HTML app response does not poison the cached HTML', async () => {
  const worker = createWorker();
  await worker.install();
  worker.setNetworkResponse('./', new Response(fs.readFileSync(path.join(APP_DIR, 'img/pult.jpg')), {
    headers: { 'Content-Type': 'image/jpeg' },
  }));
  await worker.request('./', { navigate: true });
  worker.setOnline(false);
  await assertAppHTML(await worker.request('./', { navigate: true }));
});

test('a fresh HTML response becomes the offline version', async () => {
  const worker = createWorker();
  await worker.install();
  const updatedHTML = '<!doctype html><html><title>Updated app</title><body>New version</body></html>';
  worker.setNetworkResponse('./?from=pwa', new Response(updatedHTML, {
    headers: { 'Content-Type': 'text/html; charset=utf-8' },
  }));
  await assertAppHTML(await worker.request('./?from=pwa', { navigate: true }), updatedHTML);
  worker.setOnline(false);
  await assertAppHTML(await worker.request('index.html', { navigate: true }), updatedHTML);
});

test('missing resources are fetched once and cached for the next offline request', async () => {
  const worker = createWorker();
  await worker.install();
  const resources = ['snd/comp_loop.mp3', 'exterior.js', 'exterior.css'];
  for (const resource of resources) {
    await worker.evict(resource);
    const response = await worker.request(resource);
    assert.equal(response.status, 200, resource);
  }
  worker.setOnline(false);
  for (const resource of resources) {
    const response = await worker.request(resource);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()), fs.readFileSync(path.join(APP_DIR, resource)), resource);
  }
});
