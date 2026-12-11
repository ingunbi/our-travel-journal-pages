(() => {
  'use strict';
  const content = window.INYEON;
  if (!content) return;
  const $ = (selector) => document.querySelector(selector);
  const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]));
  const textWithBreaks = (value) => escapeHTML(value).replace(/\n/g, '<br>');
  const recorded = content.journeys.filter((journey) => journey.state === 'recorded').sort((a, b) => b.start.localeCompare(a.start));
  const upcoming = content.journeys.filter((journey) => journey.state === 'planned');
  const journeyMap = new Map(content.journeys.map((journey) => [journey.id, journey]));
  let activeYear = 'all';
  const image = (photo, attributes = '') => `<img src="${escapeHTML(photo.src)}" alt="${escapeHTML(photo.alt)}"${photo.width ? ` width="${Number(photo.width)}"` : ''}${photo.height ? ` height="${Number(photo.height)}"` : ''} loading="lazy" decoding="async" style="--photo-position:${escapeHTML(photo.objectPosition || '50% 50%')}" ${attributes}>`;

  $('#journeys-title').innerHTML = textWithBreaks(content.collection.title);
  $('#collection-intro').textContent = content.collection.intro;
  const years = [...new Set(recorded.map((journey) => journey.start.slice(0, 4)))].sort().reverse();
  $('#journey-filters').innerHTML = `<button class="journey-filter" type="button" data-year-filter="all" aria-pressed="true">모든 여행</button>${years.map((year) => `<button class="journey-filter" type="button" data-year-filter="${year}" aria-pressed="false">${year}년</button>`).join('')}`;
  function renderJourneys() {
    $('#journey-index').innerHTML = recorded.filter((journey) => activeYear === 'all' || journey.start.startsWith(activeYear)).map((journey) => `<a class="journey-link" id="journey-${escapeHTML(journey.id)}" href="${escapeHTML(journey.url)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHTML(journey.title)} 여행 펼치기 (새 탭)"><span class="journey-media">${image(journey.photo, 'class="journey-thumb"')}</span><div class="journey-copy"><p class="journey-meta"><span class="journey-country">${escapeHTML(journey.country)}</span><span class="journey-dates"><time datetime="${journey.start}">${journey.start.replaceAll('-', '.')}</time> – <time datetime="${journey.end}">${journey.end.replaceAll('-', '.')}</time></span></p><h3>${escapeHTML(journey.title)}</h3><p class="journey-line">${escapeHTML(journey.line)}</p></div><span class="journey-arrow" aria-hidden="true">↗</span></a>`).join('');
    document.querySelectorAll('[data-year-filter]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.yearFilter === activeYear)));
    $('#journey-filter-status').textContent = activeYear === 'all' ? '모든 여행 기록을 보고 있습니다.' : `${activeYear}년 여행 기록을 보고 있습니다.`;
  }
  renderJourneys();
  $('#journey-filters').addEventListener('click', (event) => { const button = event.target.closest('[data-year-filter]'); if (!button) return; activeYear = button.dataset.yearFilter; renderJourneys(); });
  $('#next-journey').innerHTML = upcoming.length ? `<div class="next-intro"><p class="eyebrow">${escapeHTML(content.collection.upcomingLabel)}</p><p>${escapeHTML(content.collection.upcomingIntro)}</p></div><div class="next-list">${upcoming.map((journey) => `<a class="next-link" id="journey-${escapeHTML(journey.id)}" href="${escapeHTML(journey.url)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHTML(journey.title)} 여행 준비 노트 (새 탭)"><div><small>${escapeHTML(journey.country)} · ${escapeHTML(journey.start.slice(0, 7).replace('-', '.'))} · 준비 중</small><h3>${escapeHTML(journey.title)}</h3><p>${escapeHTML(journey.line)}</p></div><span aria-hidden="true">↗</span></a>`).join('')}</div>` : '';
  $('#next-journey').hidden = !upcoming.length;
  $('#footer-headline').innerHTML = textWithBreaks(content.footer.headline);
  $('#footer-line').textContent = content.footer.line;
  $('#footer-signature').textContent = content.footer.shortSignature;

  async function setupCoverPhotos() {
    const photos = content.hero.photos;
    const cover = $('#cover');
    const media = $('#cover-media');
    const controls = $('#cover-controls');
    const previous = controls?.querySelector('[data-cover-step="-1"]');
    const rotation = $('#cover-rotation');
    const status = $('#cover-status');
    if (!photos?.length || !cover || !media || !controls || !previous || !rotation || !status) return;

    const rotationInterval = 3000;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const failedPhotos = new Set();
    const shownPhotos = [];
    let historyIndex = -1;
    let currentImage;
    let currentIndex;
    let playing = false;
    let coverVisible = !('IntersectionObserver' in window);
    let changing = false;
    let queuedStep = 0;
    let timer;

    function createCoverImage(photo, priority) {
      const coverImage = new Image(photo.width, photo.height);
      coverImage.className = 'cover-image';
      coverImage.alt = '';
      coverImage.style.setProperty('--image-position', photo.objectPosition || '50% 50%');
      coverImage.style.setProperty('--mobile-position', photo.mobileObjectPosition || photo.objectPosition || '50% 50%');
      if (priority) coverImage.fetchPriority = priority;
      coverImage.src = photo.src;
      return coverImage;
    }

    function shuffledRound(avoidFirst) {
      const order = photos.map((_, index) => index).filter((index) => !failedPhotos.has(index));
      for (let index = order.length - 1; index > 0; index--) {
        const swap = Math.floor(Math.random() * (index + 1));
        [order[index], order[swap]] = [order[swap], order[index]];
      }
      if (order.length > 1 && order[0] === avoidFirst) {
        const swap = 1 + Math.floor(Math.random() * (order.length - 1));
        [order[0], order[swap]] = [order[swap], order[0]];
      }
      return order;
    }

    function rememberPhoto(index) {
      shownPhotos.push(index);
      if (shownPhotos.length > photos.length * 2) shownPhotos.shift();
      historyIndex = shownPhotos.length - 1;
    }

    function previousHistoryIndex() {
      for (let index = historyIndex - 1; index >= 0; index--) {
        const photoIndex = shownPhotos[index];
        if (photoIndex !== currentIndex && !failedPhotos.has(photoIndex)) return index;
      }
      return -1;
    }

    const firstPhotoKey = 'inyeon-journal-first-cover-photo';
    let previousFirstSrc;
    try {
      previousFirstSrc = window.localStorage.getItem(firstPhotoKey);
    } catch {
      // The cover still works if browser storage is disabled.
    }
    const previousFirstIndex = photos.findIndex((photo) => photo.src === previousFirstSrc);
    let remaining = shuffledRound(previousFirstIndex);

    while (remaining.length) {
      const index = remaining[0];
      const photo = photos[index];
      const firstImage = createCoverImage(photo, 'high');
      try {
        await firstImage.decode();
      } catch {
        failedPhotos.add(index);
        remaining.shift();
        continue;
      }
      firstImage.classList.add('is-current');
      media.append(firstImage);
      currentImage = firstImage;
      currentIndex = index;
      remaining.shift();
      rememberPhoto(index);
      try {
        window.localStorage.setItem(firstPhotoKey, photo.src);
      } catch {
        // Keeping a visible cover does not depend on browser storage.
      }
      break;
    }
    if (!currentImage || failedPhotos.size === photos.length - 1) return;
    previous.disabled = true;

    function canRotate() {
      return playing && coverVisible && !document.hidden && failedPhotos.size < photos.length - 1;
    }

    function schedule(delay = rotationInterval) {
      clearTimeout(timer);
      if (canRotate() && !changing) timer = setTimeout(() => changePhoto(1), delay);
    }

    function setPlaying(next) {
      playing = next;
      rotation.dataset.playing = String(playing);
      rotation.setAttribute('aria-label', playing ? '사진 자동 전환 일시 정지' : '사진 자동 전환 재생');
      schedule();
    }

    function nextUnseenIndex() {
      // A history step can already have brought the next queued photo into view.
      while (remaining.length && (remaining[0] === currentIndex || failedPhotos.has(remaining[0]))) {
        remaining.shift();
      }
      if (!remaining.length) remaining = shuffledRound(currentIndex);
      return remaining[0] === currentIndex ? undefined : remaining[0];
    }

    async function changePhoto(step, manual = false) {
      if (changing) {
        if (manual) queuedStep = step;
        return;
      }
      clearTimeout(timer);

      changing = true;
      let nextDelay = rotationInterval;
      try {
        while (manual || canRotate()) {
          const backIndex = step < 0 ? previousHistoryIndex() : -1;
          const nextIndex = step < 0 ? shownPhotos[backIndex] : nextUnseenIndex();
          if (nextIndex === undefined) break;
          const photo = photos[nextIndex];
          const incoming = createCoverImage(photo);
          try {
            await incoming.decode();
          } catch {
            failedPhotos.add(nextIndex);
            continue;
          }
          if (!manual && !canRotate()) return;

          // Keep the old photo visible while the decoded photo fades in above it.
          const outgoing = currentImage;
          media.append(incoming);
          incoming.getBoundingClientRect();
          const transitionStartedAt = performance.now();
          incoming.classList.add('is-current');
          currentImage = incoming;
          currentIndex = nextIndex;
          if (step < 0) {
            historyIndex = backIndex;
          } else {
            remaining.shift();
            rememberPhoto(nextIndex);
          }
          if (manual) status.textContent = `${currentIndex + 1} / ${photos.length}. ${photo.alt}`;

          const transitions = incoming.getAnimations?.() || [];
          await Promise.allSettled(transitions.map((animation) => animation.finished));
          outgoing.remove();
          nextDelay = Math.max(0, rotationInterval - (performance.now() - transitionStartedAt));
          return;
        }
        if (manual && step > 0) status.textContent = '다른 표지 사진을 불러오지 못했습니다.';
        if (failedPhotos.size === photos.length - 1) setPlaying(false);
      } finally {
        changing = false;
        previous.disabled = previousHistoryIndex() === -1;
        if (queuedStep) {
          const step = queuedStep;
          queuedStep = 0;
          changePhoto(step, true);
        } else {
          schedule(nextDelay);
        }
      }
    }

    controls.querySelectorAll('[data-cover-step]').forEach((button) => {
      button.addEventListener('click', () => {
        setPlaying(false);
        changePhoto(Number(button.dataset.coverStep), true);
      });
    });
    rotation.addEventListener('click', () => setPlaying(!playing));
    controls.addEventListener('focusin', (event) => {
      if (event.target.matches(':focus-visible')) setPlaying(false);
    });
    reducedMotion.addEventListener('change', (event) => {
      if (event.matches) setPlaying(false);
    });
    document.addEventListener('visibilitychange', () => schedule());
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([entry]) => {
        coverVisible = entry.intersectionRatio >= 0.25;
        schedule();
      }, { threshold: 0.25 }).observe(cover);
    }
    controls.hidden = false;
    setPlaying(!reducedMotion.matches);
  }
  setupCoverPhotos();

  function followHash() {
    if (['#stories', '#stories-title', '#brand-story', '#perspective'].includes(location.hash) || location.hash.startsWith('#story/')) {
      history.replaceState(null, '', '#about');
      $('#about').scrollIntoView({ block: 'start', behavior: 'instant' });
      return;
    }
    const journeyId = location.hash.match(/^#(?:journey|day)\/([^/]+)/)?.[1];
    if (!journeyId || !journeyMap.has(journeyId)) return;
    if (activeYear !== 'all') {
      activeYear = 'all';
      renderJourneys();
    }
    const target = document.getElementById('journey-' + journeyId);
    if (target) {
      target.scrollIntoView({ block: 'center', behavior: 'auto' });
      target.focus({ preventScroll: true });
    }
    if (location.hash.startsWith('#day/')) history.replaceState(null, '', '#journey/' + journeyId);
  }
  window.addEventListener('hashchange', followHash);
  window.addEventListener('popstate', followHash);
  requestAnimationFrame(() => {
    followHash();
    // Resolve section links after the journey list has taken its final space.
    const sectionId = location.hash.slice(1);
    if (['home', 'journeys', 'about'].includes(sectionId)) {
      document.getElementById(sectionId)?.scrollIntoView({ block: 'start', behavior: 'instant' });
    }
  });
})();
