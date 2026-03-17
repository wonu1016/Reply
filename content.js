// content.js — 실시간 댓글/답글/쇼츠 + action/class 대응 + 플로팅 설정 UI(FAB) (v1.6)
  console.log("실시간 댓글 순화기 로드됨. (v1.6 — 플로팅 톱니바퀴 설정 UI)");

  /** === 저장키/기본값 === */
  const STORE_KEYS = {
    enabled: "enabled",
    serverUrl: "server_url",
    fabPos: "fab_position"
  };
  const DEFAULTS = {
    enabled: true,
    serverUrl: "https://let-advertisement-arrangements-physically.trycloudflare.com/purify",
    fabPos: { right: 16, bottom: 16 }
  };

  /** === 상태 === */
  let ENABLED = true;
  let SERVER_URL = DEFAULTS.serverUrl;
  let scanTimer = null;
  let isObserving = false;
  let booted = false;

  /** === 저장/로드 유틸 === */
  function loadSettings() {
    return new Promise((resolve) => {
      chrome.storage.local.get(
        {
          [STORE_KEYS.enabled]: DEFAULTS.enabled,
          [STORE_KEYS.serverUrl]: DEFAULTS.serverUrl,
          [STORE_KEYS.fabPos]: DEFAULTS.fabPos
        },
        (res) => resolve(res)
      );
    });
  }
  function saveSettings(patch) {
    return new Promise((resolve) => chrome.storage.local.set(patch, resolve));
  }

  /** === 댓글 텍스트 엘리먼트 === */
  function getContentTextElement(renderer) {
    return (
      renderer.querySelector("#content-text") ||
      renderer.querySelector("yt-attributed-string#content-text") ||
      renderer.querySelector("span#content-text")
    );
  }

  /** === 액션별 스타일 === */
  function applyActionStyle(renderer, action) {
    const map = {
      delete: "rgba(244, 67, 54, 0.12)",
      rewrite: "rgba(255, 193, 7, 0.12)",
      keep: "rgba(76, 175, 80, 0.08)"
    };
    renderer.style.backgroundColor = map[action] || "rgba(76, 175, 80, 0.08)";
  }

  /** === 액션바 === */
  function ensureActionBar(renderer) {
    let bar = renderer.querySelector(".purify-action-bar");
    if (bar) return bar;
    bar = document.createElement("div");
    bar.className = "purify-action-bar";
    bar.style.display = "flex";
    bar.style.gap = "8px";
    bar.style.marginTop = "6px";
    bar.style.flexWrap = "wrap";
    bar.style.alignItems = "center";
    bar.style.fontSize = "12px";
    const contentText = getContentTextElement(renderer);
    (contentText?.parentElement || renderer).appendChild(bar);
    return bar;
  }
  function createButton(label, onClick) {
    const btn = document.createElement("button");
    btn.textContent = label;
    btn.style.padding = "4px 8px";
    btn.style.borderRadius = "6px";
    btn.style.border = "1px solid currentColor";
    btn.style.background = "transparent";
    btn.style.cursor = "pointer";
    btn.addEventListener("click", onClick);
    return btn;
  }
  function createBadge(text) {
    const badge = document.createElement("span");
    badge.textContent = text;
    badge.style.padding = "2px 6px";
    badge.style.border = "1px solid currentColor";
    badge.style.borderRadius = "999px";
    badge.style.opacity = "0.9";
    badge.style.userSelect = "none";
    return badge;
  }

  /** === 메인 처리 === */
  // 무한 분석 중인 댓글을 방지하기 위해 타임아웃 로직을 추가합니다.
  async function purifyRenderer(renderer) {
    if (!ENABLED || !renderer || renderer.dataset.purified === "true" || renderer.dataset.processing === "true") return;

    const contentTextElement = getContentTextElement(renderer);
    if (!contentTextElement) return;

    const originalText = (contentTextElement.textContent || "").trim();
    if (!originalText) return;

    renderer.dataset.processing = "true"; // 처리 중 상태 설정
    renderer.dataset.originalText = originalText; // 원본 텍스트 저장
    renderer.style.backgroundColor = "rgba(255, 235, 59, 0.08)";
    const prevText = originalText;
    contentTextElement.textContent = `[분석 중...]`;

    // 타임아웃 설정 (예: 10초 후 분석 실패 처리)
    const timeout = setTimeout(() => {
      contentTextElement.textContent = `[시간 초과] ${prevText}`;
      renderer.style.backgroundColor = "rgba(244, 67, 54, 0.08)";
      renderer.dataset.purified = "true"; // 타임아웃 시에도 purified 설정
      renderer.dataset.processing = "false"; // 처리 중 상태 해제
      console.error("분석 타임아웃 발생:", prevText);
    }, 10000); // 10초

    try {
      const response = await fetch(SERVER_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: prevText })
      });
      if (!response.ok) throw new Error(`서버 오류: ${response.status}`);

      const data = await response.json();
      const purified = data.purified_text || prevText;
      const action = data.action || "keep"; // 액션에 따라 색깔 분류

      clearTimeout(timeout); // 성공 시 타임아웃 제거

      contentTextElement.textContent = purified;
      renderer.dataset.purified = "true";
      renderer.dataset.processing = "false"; // 처리 중 상태 해제

      // 색깔 분류 추가
      applyActionStyle(renderer, action);

      const bar = ensureActionBar(renderer);
      bar.innerHTML = "";

      // ✅ 순화 보기/원본 보기 버튼 추가
      let isShowingOriginal = false;
      const toggleBtn = createButton("원본 보기", () => {
        if (isShowingOriginal) {
          contentTextElement.textContent = purified;
          toggleBtn.textContent = "원본 보기";
          applyActionStyle(renderer, action); // 순화된 댓글에 색깔 적용
        } else {
          contentTextElement.textContent = prevText;
          toggleBtn.textContent = "필터링 보기";
          renderer.style.backgroundColor = ""; // 배경색 초기화
        }
        isShowingOriginal = !isShowingOriginal;
      });
      bar.appendChild(toggleBtn);
    } catch (err) {
      clearTimeout(timeout); // 실패 시 타임아웃 제거
      console.error("순화 처리 오류:", err);
      contentTextElement.textContent = `[서버 연결 오류] ${originalText}`;
      renderer.style.backgroundColor = "rgba(244, 67, 54, 0.08)";
      renderer.dataset.purified = "true"; // 오류 시에도 purified 설정
      renderer.dataset.processing = "false"; // 처리 중 상태 해제
    }
  }

  /** === 옵저버 === */
  const intersectionObserver = new IntersectionObserver(
    (entries, observer) => {
      if (!ENABLED) return;
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const renderer = entry.target;
        if (renderer && renderer.dataset.purified !== "true") {
          purifyRenderer(renderer);
        }
        observer.unobserve(renderer);
      });
    },
    { rootMargin: "0px 0px 300px 0px" }
  );
  function collectRenderers(root = document) {
    return root.querySelectorAll(
      "ytd-comment-thread-renderer, ytd-comment-renderer, ytd-comment-view-model"
    );
  }
  function observeNewRenderers(root = document) {
    if (!ENABLED) return;
    const nodes = collectRenderers(root);
    nodes.forEach((node) => {
      if (node instanceof HTMLElement && node.dataset.purifyObserved !== "true") {
        intersectionObserver.observe(node);
        node.dataset.purifyObserved = "true";
      }
    });
  }
  const mutationObserver = new MutationObserver((mutations) => {
    if (!ENABLED) return;
    for (const m of mutations) {
      m.addedNodes.forEach((node) => {
        if (!(node instanceof HTMLElement)) return;
        if (
          node.matches?.(
            "ytd-comment-thread-renderer, ytd-comment-renderer, ytd-comment-view-model"
          )
        ) {
          observeNewRenderers(node);
        } else {
          const inner = node.querySelector?.(
            "ytd-comment-thread-renderer, ytd-comment-renderer, ytd-comment-view-model"
          );
          if (inner) observeNewRenderers(node);
        }
      });
    }
  });

  /** === on/off 제어 === */
  function startObserving() {
    if (isObserving) return;
    mutationObserver.observe(document.documentElement || document.body, {
      childList: true,
      subtree: true
    });
    observeNewRenderers(document);
    scanTimer = setInterval(() => observeNewRenderers(document), 1500);
    isObserving = true;
    console.log("[순화기] 동작: 켜짐");
  }
  function stopObserving() {
    if (!isObserving) return;
    try { mutationObserver.disconnect(); } catch {}
    try { intersectionObserver.disconnect(); } catch {}
    if (scanTimer) { clearInterval(scanTimer); scanTimer = null; }
    isObserving = false;
    console.log("[순화기] 동작: 꺼짐");
  }
  function setEnabled(next) {
    ENABLED = !!next;
    if (ENABLED) startObserving(); else stopObserving();
  }

  /** === 플로팅 설정 UI(FAB + 패널) === */
  function injectFloatingUI(pos = DEFAULTS.fabPos) {
    if (document.getElementById("purify-fab")) return; // 중복 방지

    // 스타일 삽입
    const style = document.createElement("style");
    style.textContent = `
      #purify-fab {
        position: fixed;
        right: ${pos.right}px;
        bottom: ${pos.bottom}px;
        width: 44px; height: 44px;
        border-radius: 50%;
        background: #202124; color: #fff;
        border: 1px solid #3c4043;
        box-shadow: 0 4px 12px rgba(0,0,0,.25);
        display: flex; align-items: center; justify-content: center;
        z-index: 2147483647; cursor: pointer; user-select: none;
      }
      #purify-fab:hover { filter: brightness(1.1); }
      #purify-fab svg { width: 22px; height: 22px; }

      #purify-panel {
        position: fixed;
        right: ${pos.right + 52}px;
        bottom: ${pos.bottom}px;
        width: 300px;
        height: 150px;
        background: #202124;
        color: #fff;
        border-radius: 12px;
        box-shadow: 0 4px 12px rgba(0,0,0,.25);
        display: none;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        z-index: 2147483647;
      }
      #purify-panel .status {
        font-size: 24px;
        font-weight: bold;
        margin-bottom: 16px;
      }
      #purify-panel .toggle {
        width: 80px;
        height: 40px;
        border-radius: 20px;
        background: #4CAF50;
        display: flex;
        align-items: center;
        justify-content: center;
        color: #fff;
        font-size: 16px;
        cursor: pointer;
      }
      #purify-panel .toggle.off {
        background: #F44336;
      }
    `;
    document.documentElement.appendChild(style);

    // FAB (톱니 아이콘)
    const fab = document.createElement("div");
    fab.id = "purify-fab";
    fab.title = "실시간 댓글 순화기 설정";
    fab.innerHTML = `
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M12 15.5A3.5 3.5 0 1 0 12 8.5a3.5 3.5 0 0 0 0 7z"/>
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.12a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.12a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06A2 2 0 1 1 7.07 3.3l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.12a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06A2 2 0 1 1 20.7 7.07l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c0 .66.39 1.26 1 1.51.31.12.66.19 1 .19a2 2 0 1 1 0 4h-.12a1.65 1.65 0 0 0-1.51 1Z"/>
      </svg>`;
    document.documentElement.appendChild(fab);

    // 패널 생성
    const panel = document.createElement("div");
    panel.id = "purify-panel";
    const status = document.createElement("div");
    status.className = "status";
    status.textContent = "Reply";
    const toggle = document.createElement("div");
    toggle.className = `toggle ${ENABLED ? "" : "off"}`;
    toggle.textContent = ENABLED ? "ON" : "OFF";

    toggle.addEventListener("click", async () => {
      ENABLED = !ENABLED;
      status.textContent = "Reply";
      toggle.className = `toggle ${ENABLED ? "" : "off"}`;
      toggle.textContent = ENABLED ? "ON" : "OFF";
      await saveSettings({ [STORE_KEYS.enabled]: ENABLED });
      setEnabled(ENABLED);
    });

    panel.appendChild(status);
    panel.appendChild(toggle);
    document.documentElement.appendChild(panel);

    // FAB 클릭 → 패널 토글
    fab.addEventListener("click", () => {
      panel.style.display = panel.style.display === "none" ? "flex" : "none";
    });
  }

  // 초기화 ㅇㄱㅇㄴㄱ...
  async function init() {
    const { [STORE_KEYS.enabled]: enabled, [STORE_KEYS.serverUrl]: serverUrl, [STORE_KEYS.fabPos]: fabPos } = await loadSettings();
    ENABLED = !!enabled;
    SERVER_URL = serverUrl || DEFAULTS.serverUrl;

    injectFloatingUI(fabPos || DEFAULTS.fabPos);
    setEnabled(ENABLED);

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (STORE_KEYS.enabled in changes) setEnabled(changes[STORE_KEYS.enabled].newValue);
      if (STORE_KEYS.serverUrl in changes) SERVER_URL = changes[STORE_KEYS.serverUrl].newValue || DEFAULTS.serverUrl;
    });

    if (!booted) {
      booted = true;
      console.log("댓글/답글/쇼츠 감지 준비 완료. (v1.6)");
    }
  }

  /** === 옵저버 가동/중지 === */
  function startObserversOnce() {
    if (isObserving) return;
    mutationObserver.observe(document.documentElement || document.body, { childList: true, subtree: true });
    observeNewRenderers(document);
    scanTimer = setInterval(() => observeNewRenderers(document), 1500);
    isObserving = true;
  }
  function stopObserversOnce() {
    if (!isObserving) return;
    try { mutationObserver.disconnect(); } catch {}
    try { intersectionObserver.disconnect(); } catch {}
    if (scanTimer) { clearInterval(scanTimer); scanTimer = null; }
    isObserving = false;
  }

  // setEnabled에서 호출
  function startObserving() { startObserversOnce(); }
  function stopObserving() { stopObserversOnce(); }

  /** === 실행 === */
  init();
