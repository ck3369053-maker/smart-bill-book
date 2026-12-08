/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-afac4cd2'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "smart-bill-book-logo.png",
    "revision": "daa97b358d3c5fd9bef0b3a4bd5af18a"
  }, {
    "url": "registerSW.js",
    "revision": "1872c500de691dce40960bb85481de07"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "80f4f0abf3d9dfe96469905b18390e12"
  }, {
    "url": "pwa-maskable-192x192.png",
    "revision": "445120e8ff5919c4fdf96f97464ca512"
  }, {
    "url": "pwa-512x512.png",
    "revision": "daa97b358d3c5fd9bef0b3a4bd5af18a"
  }, {
    "url": "pwa-192x192.png",
    "revision": "b0f1bf4338ee199d3732738fc4ae8637"
  }, {
    "url": "privacy.html",
    "revision": "06767438b347882efdce42da2c57607c"
  }, {
    "url": "privacy-policy.html",
    "revision": "05b91a1b7c14ead69932bee0789a3af1"
  }, {
    "url": "index.html",
    "revision": "12f9b32ff3bfce653091e8ab8daf9a27"
  }, {
    "url": "favicon.ico",
    "revision": "0bc6615ffe32ba9dbe56711f9fa250e6"
  }, {
    "url": "favicon-32x32.png",
    "revision": "87808b043cd760d3528c1ca94d5efb6d"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "398ae97d5188d459914034e51ffaf046"
  }, {
    "url": "assets/purify.es-Dzkdzyfv.js",
    "revision": null
  }, {
    "url": "assets/index.es-ffdTTmIN.js",
    "revision": null
  }, {
    "url": "assets/index-CX9ydIxm.js",
    "revision": null
  }, {
    "url": "assets/index-C-Q0Bzvy.css",
    "revision": null
  }, {
    "url": "assets/html2canvas-CxbeR-NM.js",
    "revision": null
  }, {
    "url": "assets/aistudio/91401762-1df7-475c-98b5-540ffd4288eb_bc63eeff.webp",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "398ae97d5188d459914034e51ffaf046"
  }, {
    "url": "favicon-32x32.png",
    "revision": "87808b043cd760d3528c1ca94d5efb6d"
  }, {
    "url": "favicon.ico",
    "revision": "0bc6615ffe32ba9dbe56711f9fa250e6"
  }, {
    "url": "pwa-192x192.png",
    "revision": "b0f1bf4338ee199d3732738fc4ae8637"
  }, {
    "url": "pwa-512x512.png",
    "revision": "daa97b358d3c5fd9bef0b3a4bd5af18a"
  }, {
    "url": "pwa-maskable-192x192.png",
    "revision": "445120e8ff5919c4fdf96f97464ca512"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "80f4f0abf3d9dfe96469905b18390e12"
  }, {
    "url": "smart-bill-book-logo.png",
    "revision": "daa97b358d3c5fd9bef0b3a4bd5af18a"
  }, {
    "url": "manifest.webmanifest",
    "revision": "f2eaa6a054e7ddc8e8f0e14c0801d4eb"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html")));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');

}));
