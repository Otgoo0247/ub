/* pwa.js — service worker бүртгэж, «Апп болгон суулгах» товчийг (#ub-install) идэвхжүүлнэ.
 * Android/Chrome: beforeinstallprompt; iPhone (Safari): «Хуваалцах → Нүүр дэлгэцэнд нэмэх» зааврыг харуулна. */
(function () {
  'use strict';
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });
  }
  const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  let deferred = null;
  const box = () => document.getElementById('ub-install');
  function show(mode) {
    const b = box(); if (!b || standalone) return;
    b.hidden = false;
    const btn = b.querySelector('button'), hint = b.querySelector('.ub-install-hint');
    if (mode === 'ios') { if (btn) btn.hidden = true; if (hint) hint.textContent = 'iPhone: Safari-ийн доор байрлах «Хуваалцах» (□↑) → «Нүүр дэлгэцэнд нэмэх» (Add to Home Screen).'; }
    else if (btn) btn.hidden = false;
  }
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; show('prompt'); });
  window.addEventListener('appinstalled', () => { const b = box(); if (b) b.hidden = true; deferred = null; });
  document.addEventListener('DOMContentLoaded', () => {
    const b = box(); if (!b) return;
    const btn = b.querySelector('button');
    if (btn) btn.addEventListener('click', async () => { if (!deferred) return; deferred.prompt(); await deferred.userChoice.catch(() => null); deferred = null; b.hidden = true; });
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) && !/CriOS|FxiOS/.test(navigator.userAgent);
    if (ios && !standalone) show('ios');
  });
})();
