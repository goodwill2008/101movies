import { api, appendApiToken, maybeReloadForStaleApiToken } from "../api";
import { hasPendingBrowseFocus, tryRestoreBrowseFocus } from "../browseFocus";
import {
  BOOKMARK_PAGE_HOST,
  BOOKMARK_PAGE_URL,
} from "../components/BookmarkModal";
import { createMediaCard } from "../components/MediaCard";
import { t } from "../i18n";
import { icons } from "../icons";
import { MediaItem } from "../types";
import {
  GRID_COLS_CLASS,
  GRID_ROWS_CLASS,
  appendGridPlaceholders,
  attachGridEdgePagination,
  attachHorizontalSwipe,
  attachWheelPagination,
  cn,
  copyTextWithFallback,
  escapeHtml,
  observeResponsiveGrid,
  renderSkeletonCards,
} from "../utils";
import type { ViewCleanup } from "./Home";
import authorNoteRaw from "../../NOTE.txt?raw";

const CONTACT_EMAIL = "asong@muse.ai";
const AUTHOR_NOTE = authorNoteRaw.trim();

interface PulseStats {
  views: number;
  visitors: number;
}

let cachedSearchQuery = "";
let cachedSearchResults: MediaItem[] = [];
let cachedPulse: PulseStats | null = null;
let pulseFetchStarted = false;

function formatCompactParts(val: number): { num: string; unit: string } {
  const n = Math.max(0, Math.round(val));
  if (n >= 1_000_000) {
    return {
      num: (n / 1_000_000).toFixed(1).replace(/\.0$/, ""),
      unit: "M",
    };
  }
  if (n >= 1_000) {
    return {
      num: (n / 1_000).toFixed(1).replace(/\.0$/, ""),
      unit: "K",
    };
  }
  return { num: String(n), unit: "" };
}

export function mount(container: HTMLElement): ViewCleanup {
  const ac = new AbortController();
  const { signal } = ac;

  const urlQuery =
    typeof window !== "undefined"
      ? (new URLSearchParams(window.location.search).get("q") || "").trim()
      : "";

  const SEARCH_PAGE_KEY = "search_page";
  const SEARCH_PAGE_QUERY_KEY = "search_page_query";

  function readSavedSearchPage(q: string): number {
    const trimmed = q.trim();
    if (!trimmed) return 0;
    try {
      const savedQ = sessionStorage.getItem(SEARCH_PAGE_QUERY_KEY) || "";
      if (savedQ !== trimmed) return 0;
      const n = parseInt(sessionStorage.getItem(SEARCH_PAGE_KEY) || "0", 10);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    } catch {
      return 0;
    }
  }

  function saveSearchPage(q: string, p: number) {
    const trimmed = q.trim();
    try {
      if (!trimmed || p <= 0) {
        sessionStorage.removeItem(SEARCH_PAGE_KEY);
        sessionStorage.removeItem(SEARCH_PAGE_QUERY_KEY);
      } else {
        sessionStorage.setItem(SEARCH_PAGE_QUERY_KEY, trimmed);
        sessionStorage.setItem(SEARCH_PAGE_KEY, String(p));
      }
    } catch {}
  }

  let query = urlQuery || cachedSearchQuery;
  let results: MediaItem[] = urlQuery
    ? urlQuery === cachedSearchQuery && cachedSearchResults.length > 0
      ? cachedSearchResults
      : []
    : cachedSearchResults;
  let loading = false;
  let hasError = false;
  let page = readSavedSearchPage(query);
  let isComposing = false;

  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let searchAbort: AbortController | null = null;
  let gridRenderAbort: AbortController | null = null;
  let copyFeedbackTimer: ReturnType<typeof setTimeout> | null = null;

  let gridState = observeResponsiveGrid(
    false,
    (next) => {
      gridState = next;
      renderStage();
    },
    signal
  );

  // Build static shell
  const root = document.createElement("div");
  root.className = "browse-page";

  const topBar = document.createElement("div");
  topBar.className = "top-bar top-bar--single-row";

  const spacer = document.createElement("div");
  spacer.className = "search-spacer";

  const searchBoxWrap = document.createElement("div");
  searchBoxWrap.className = "search-box-wrap";

  const searchBox = document.createElement("div");
  searchBox.className = "search-box";
  searchBox.insertAdjacentHTML("beforeend", icons.search("search-icon"));

  const input = document.createElement("input");
  input.type = "text";
  input.name = "search-query";
  input.className = "search-input";
  input.placeholder = t("search.placeholder");
  input.value = query;
  input.tabIndex = 0;
  input.setAttribute("aria-label", t("search.aria"));

  const clearBtn = document.createElement("button");
  clearBtn.type = "button";
  clearBtn.className = "search-clear-btn";
  clearBtn.setAttribute("aria-label", t("search.clearAria"));
  clearBtn.tabIndex = 0;
  clearBtn.innerHTML = `<span class="search-clear-inner">${icons.x("", 14, 2)}</span>`;

  searchBox.append(input);
  searchBoxWrap.appendChild(searchBox);

  const rightWrap = document.createElement("div");
  rightWrap.className = "top-bar-right";
  rightWrap.style.marginLeft = "auto";

  const prevBtn = document.createElement("button");
  prevBtn.type = "button";
  prevBtn.className = "page-nav-btn";
  prevBtn.setAttribute("aria-label", t("common.prevPage"));
  prevBtn.innerHTML = icons.chevronLeft("page-nav-icon");

  const nextBtn = document.createElement("button");
  nextBtn.type = "button";
  nextBtn.className = "page-nav-btn";
  nextBtn.setAttribute("aria-label", t("common.nextPage"));
  nextBtn.innerHTML = icons.chevronRight("page-nav-icon");

  rightWrap.append(prevBtn, nextBtn);
  topBar.append(spacer, searchBoxWrap, rightWrap);

  const stage = document.createElement("div");
  stage.className = "browse-stage";

  root.append(topBar, stage);
  container.replaceChildren(root);

  function syncClearButton() {
    if (query.length > 0) {
      if (!clearBtn.parentElement) {
        searchBox.appendChild(clearBtn);
      }
    } else if (clearBtn.parentElement) {
      clearBtn.remove();
    }
  }

  function focusInputWithoutScroll() {
    try {
      input.focus({ preventScroll: true });
    } catch {
      try {
        input.focus();
      } catch {}
    }
  }

  clearBtn.addEventListener(
    "click",
    () => {
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      if (copyFeedbackTimer) {
        clearTimeout(copyFeedbackTimer);
        copyFeedbackTimer = null;
      }
      searchAbort?.abort();
      searchAbort = null;
      isComposing = false;
      cachedSearchQuery = "";
      cachedSearchResults = [];
      query = "";
      results = [];
      loading = false;
      hasError = false;
      page = 0;
      saveSearchPage("", 0);
      input.value = "";
      syncSearchUrl("");
      syncClearButton();
      renderStage();
      focusInputWithoutScroll();
    },
    { signal }
  );

  const goPrev = () => {
    if (!loading && page > 0) {
      page -= 1;
      saveSearchPage(cachedSearchQuery || query, page);
      renderStage();
    }
  };

  const goNext = () => {
    const itemsPerPage = gridState.colsPerRow * gridState.rowsPerPage;
    const totalPages = Math.ceil(results.length / itemsPerPage);
    if (!loading && page < totalPages - 1) {
      page += 1;
      saveSearchPage(cachedSearchQuery || query, page);
      renderStage();
    }
  };

  prevBtn.addEventListener("click", goPrev, { signal });
  nextBtn.addEventListener("click", goNext, { signal });
  attachHorizontalSwipe(stage, goNext, goPrev, signal);
  attachWheelPagination(root, goNext, goPrev, signal);
  attachGridEdgePagination(
    root,
    stage,
    () => page,
    () => loading,
    goNext,
    goPrev,
    signal
  );

  function syncSearchUrl(raw: string) {
    if (typeof window === "undefined") return;
    const trimmed = raw.trim();
    const nextPath = trimmed
      ? `/search?q=${encodeURIComponent(trimmed)}`
      : "/search";
    const curPath = `${window.location.pathname}${window.location.search}`;
    if (curPath !== nextPath) {
      window.history.replaceState(window.history.state, "", nextPath);
    }
    try {
      sessionStorage.setItem("last_browse_path", nextPath);
    } catch {}
  }

  function executeSearch(trimmed: string) {
    if (signal.aborted || !trimmed) return;
    if (searchAbort) {
      searchAbort.abort();
      searchAbort = null;
    }

    loading = true;
    hasError = false;
    renderStage();

    const reqAbort = new AbortController();
    searchAbort = reqAbort;
    const reqSignal = reqAbort.signal;

    api
      .search(trimmed, reqSignal)
      .then((data) => {
        if (signal.aborted || reqSignal.aborted) return;
        const filtered = data.filter(
          (item) =>
            item.media_type === "movie" ||
            item.media_type === "tv" ||
            !item.media_type
        );
        cachedSearchQuery = trimmed;
        cachedSearchResults = filtered;
        results = filtered;
        hasError = false;
      })
      .catch(() => {
        if (signal.aborted || reqSignal.aborted) return;
        results = [];
        hasError = true;
      })
      .finally(() => {
        if (!signal.aborted && !reqSignal.aborted) {
          loading = false;
          renderStage();
        }
      });
  }

  function handleQueryChange(nextVal: string) {
    query = nextVal;
    syncClearButton();

    if (debounceTimer) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    if (searchAbort) {
      searchAbort.abort();
      searchAbort = null;
    }

    const trimmed = query.trim();
    if (trimmed === cachedSearchQuery && cachedSearchResults.length > 0) {
      results = cachedSearchResults;
      loading = false;
      hasError = false;
      page = readSavedSearchPage(trimmed);
      syncSearchUrl(trimmed);
      renderStage();
      return;
    }

    page = 0;
    saveSearchPage(trimmed, 0);
    hasError = false;

    const isShortNonCjk =
      trimmed.length < 2 && !/[\u4e00-\u9fff]/.test(trimmed);
    if (trimmed.length === 0 || isShortNonCjk) {
      if (trimmed.length === 0) {
        cachedSearchQuery = "";
        cachedSearchResults = [];
      }
      results = [];
      loading = false;
      syncSearchUrl(trimmed);
      renderStage();
      return;
    }

    loading = true;
    renderStage();

    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      if (signal.aborted) return;
      syncSearchUrl(trimmed);
      executeSearch(trimmed);
    }, 550);
  }

  input.addEventListener(
    "compositionstart",
    () => {
      isComposing = true;
    },
    { signal }
  );

  input.addEventListener(
    "compositionend",
    () => {
      isComposing = false;
      handleQueryChange(input.value);
    },
    { signal }
  );

  input.addEventListener(
    "input",
    (e: Event) => {
      if (isComposing || (e as InputEvent).isComposing) {
        query = input.value;
        syncClearButton();
        return;
      }
      handleQueryChange(input.value);
    },
    { signal }
  );

  function renderStage() {
    if (signal.aborted) return;
    if (gridRenderAbort) {
      gridRenderAbort.abort();
      gridRenderAbort = null;
    }

    syncClearButton();

    const itemsPerPage = gridState.colsPerRow * gridState.rowsPerPage;
    const totalPages = Math.ceil(results.length / itemsPerPage);

    if (page >= totalPages && totalPages > 0) {
      page = Math.max(0, totalPages - 1);
      saveSearchPage(cachedSearchQuery || query, page);
    }

    prevBtn.disabled = loading || page <= 0;
    nextBtn.disabled = loading || page >= totalPages - 1;

    if (loading) {
      const grid = document.createElement("div");
      grid.className = cn(
        "media-grid",
        GRID_COLS_CLASS[gridState.colsPerRow] || "grid-cols-6",
        GRID_ROWS_CLASS[gridState.rowsPerPage] || "grid-rows-2",
        gridState.compactMeta && "is-compact-meta"
      );
      grid.style.maxHeight = gridState.maxGridHeight
        ? `${gridState.maxGridHeight}px`
        : "";
      renderSkeletonCards(grid, itemsPerPage);
      stage.replaceChildren(grid);
      return;
    }

    const visibleResults = results.slice(
      page * itemsPerPage,
      (page + 1) * itemsPerPage
    );

    if (visibleResults.length > 0) {
      const grid = document.createElement("div");
      grid.className = cn(
        "media-grid",
        GRID_COLS_CLASS[gridState.colsPerRow] || "grid-cols-6",
        GRID_ROWS_CLASS[gridState.rowsPerPage] || "grid-rows-2",
        gridState.compactMeta && "is-compact-meta"
      );
      grid.style.maxHeight = gridState.maxGridHeight
        ? `${gridState.maxGridHeight}px`
        : "";

      gridRenderAbort = new AbortController();
      const placeholderCount = Math.max(0, itemsPerPage - visibleResults.length);

      const preferZhTitle = /[\u4e00-\u9fff]/.test(cachedSearchQuery || query);
      const frag = document.createDocumentFragment();
      visibleResults.forEach((item, index) => {
        frag.appendChild(
          createMediaCard({
            item,
            colsPerRow: gridState.colsPerRow,
            isPriority: index < gridState.colsPerRow,
            showMediaType: true,
            preferZhTitle,
            signal: gridRenderAbort!.signal,
          })
        );
      });
      appendGridPlaceholders(frag, placeholderCount);
      grid.appendChild(frag);
      stage.replaceChildren(grid);
      tryRestoreBrowseFocus(grid);
      return;
    }

    const emptyWrap = document.createElement("div");
    emptyWrap.className = "empty-state";
    const trimmed = query.trim();

    if (hasError && trimmed.length > 0) {
      emptyWrap.innerHTML = `<p class="empty-state-title">${escapeHtml(
        t("search.errorTitle")
      )}</p><p class="empty-state-desc">${escapeHtml(t("search.errorDesc"))}</p>`;
    } else if (trimmed.length > 0 && (trimmed.length >= 2 || /[\u4e00-\u9fff]/.test(trimmed))) {
      emptyWrap.innerHTML = `<p class="empty-state-title">${escapeHtml(
        t("search.noResultsTitle", { query: trimmed })
      )}</p><p class="empty-state-desc">${escapeHtml(t("search.noResultsDesc"))}</p>`;
    } else {
      const emptyStack = document.createElement("div");
      emptyStack.className = "search-empty-stack";

      const pulseWrap = document.createElement("div");
      pulseWrap.className = "search-pulse-card";

      if (cachedPulse && (cachedPulse.views > 0 || cachedPulse.visitors > 0)) {
        const header = document.createElement("div");
        header.className = "search-pulse-header";

        const eyebrow = document.createElement("div");
        eyebrow.className = "search-pulse-eyebrow";
        eyebrow.innerHTML = `<span class="search-pulse-dot" aria-hidden="true"></span><span>${escapeHtml(
          t("search.statsUpdated")
        )}</span>`;

        const tag = document.createElement("span");
        tag.className = "search-pulse-tag";
        tag.textContent = t("search.statsTraffic");

        header.append(eyebrow, tag);

        const metricsRow = document.createElement("div");
        metricsRow.className = "search-pulse-metrics";

        const viewsParts = formatCompactParts(cachedPulse.views);
        const viewsStat = document.createElement("div");
        viewsStat.className = "search-pulse-stat";
        viewsStat.innerHTML = `<span class="search-pulse-num tabular-nums">${escapeHtml(
          viewsParts.num
        )}${
          viewsParts.unit
            ? `<span class="search-pulse-unit">${escapeHtml(viewsParts.unit)}</span>`
            : ""
        }</span><span class="search-pulse-label">${escapeHtml(
          t("search.statsViews")
        )}</span>`;

        const statDivider = document.createElement("div");
        statDivider.className = "search-pulse-divider";
        statDivider.setAttribute("aria-hidden", "true");

        const visitorsParts = formatCompactParts(cachedPulse.visitors);
        const visitorsStat = document.createElement("div");
        visitorsStat.className = "search-pulse-stat";
        visitorsStat.innerHTML = `<span class="search-pulse-num tabular-nums">${escapeHtml(
          visitorsParts.num
        )}${
          visitorsParts.unit
            ? `<span class="search-pulse-unit">${escapeHtml(visitorsParts.unit)}</span>`
            : ""
        }</span><span class="search-pulse-label">${escapeHtml(
          t("search.statsVisitors")
        )}</span>`;

        metricsRow.append(viewsStat, statDivider, visitorsStat);
        pulseWrap.append(header, metricsRow);
      }

      const contactBtn = document.createElement("button");
      contactBtn.type = "button";
      contactBtn.className = "search-contact-btn";
      contactBtn.setAttribute("aria-label", t("search.copyEmailAria"));
      contactBtn.title = t("search.copyEmailAria");
      contactBtn.tabIndex = 0;

      const contactMain = document.createElement("span");
      contactMain.className = "search-contact-main";
      contactMain.innerHTML = icons.mail("search-contact-icon", 16);

      const contactText = document.createElement("span");
      contactText.className = "search-contact-text";
      contactText.textContent = CONTACT_EMAIL;
      contactMain.appendChild(contactText);

      const copyInner = document.createElement("span");
      copyInner.className = "search-copy-btn-inner";
      copyInner.innerHTML = icons.copy("", 16);

      contactBtn.append(contactMain, copyInner);

      contactBtn.addEventListener("click", () => {
        void copyTextWithFallback(CONTACT_EMAIL).then((ok) => {
          if (!ok || signal.aborted) return;
          contactBtn.classList.add("is-copied");
          contactBtn.setAttribute("aria-label", t("search.copied"));
          contactBtn.title = t("search.copied");
          contactText.textContent = t("search.copied");
          copyInner.innerHTML = icons.check("", 16);
          if (copyFeedbackTimer) clearTimeout(copyFeedbackTimer);
          copyFeedbackTimer = setTimeout(() => {
            copyFeedbackTimer = null;
            if (signal.aborted) return;
            contactBtn.classList.remove("is-copied");
            contactBtn.setAttribute("aria-label", t("search.copyEmailAria"));
            contactBtn.title = t("search.copyEmailAria");
            contactText.textContent = CONTACT_EMAIL;
            copyInner.innerHTML = icons.copy("", 16);
          }, 1800);
        });
      });

      const guideLink = document.createElement("a");
      guideLink.className = "search-contact-btn search-guide-link";
      guideLink.href = BOOKMARK_PAGE_URL;
      guideLink.target = "_blank";
      guideLink.rel = "noopener noreferrer";
      guideLink.tabIndex = 0;
      guideLink.setAttribute("aria-label", t("search.bookmarkAria"));
      guideLink.title = t("search.bookmarkAria");

      const guideMain = document.createElement("span");
      guideMain.className = "search-contact-main";
      guideMain.innerHTML = icons.compass("search-contact-icon", 16);

      const guideText = document.createElement("span");
      guideText.className = "search-contact-text";
      guideText.textContent = BOOKMARK_PAGE_HOST;
      guideMain.appendChild(guideText);

      const guideBadge = document.createElement("span");
      guideBadge.className = "search-guide-badge-inner";
      guideBadge.innerHTML = `<span>${escapeHtml(
        t("search.bookmarkBadge")
      )}</span>${icons.externalLink("search-guide-ext-icon", 12)}`;

      guideLink.append(guideMain, guideBadge);

      const tvAppLink = document.createElement("a");
      tvAppLink.className = "search-contact-btn search-guide-link";
      tvAppLink.href = "/downloads/101movies-tv.apk";
      tvAppLink.setAttribute("download", "101movies-tv.apk");
      tvAppLink.tabIndex = 0;
      tvAppLink.setAttribute("aria-label", t("search.tvAppAria"));
      tvAppLink.title = t("search.tvAppAria");

      const tvAppMain = document.createElement("span");
      tvAppMain.className = "search-contact-main";
      tvAppMain.innerHTML = icons.tv("search-contact-icon", 16);

      const tvAppText = document.createElement("span");
      tvAppText.className = "search-contact-text";
      tvAppText.textContent = t("search.tvAppLabel");
      tvAppMain.appendChild(tvAppText);

      const tvAppBadge = document.createElement("span");
      tvAppBadge.className = "search-guide-badge-inner";
      tvAppBadge.innerHTML = `<span>${escapeHtml(
        t("search.tvAppBadge")
      )}</span>${icons.download("search-guide-ext-icon", 13)}`;

      tvAppLink.append(tvAppMain, tvAppBadge);

      pulseWrap.append(contactBtn, guideLink, tvAppLink);
      emptyStack.appendChild(pulseWrap);

      if (AUTHOR_NOTE) {
        const noteCard = document.createElement("div");
        noteCard.className = "search-note-card";

        const noteRow = document.createElement("div");
        noteRow.className = "search-author-note";
        noteRow.innerHTML = icons.messageSquare("search-note-icon", 16);

        const noteText = document.createElement("span");
        noteText.className = "search-note-text";
        noteText.textContent = AUTHOR_NOTE;
        noteRow.appendChild(noteText);

        noteCard.appendChild(noteRow);
        emptyStack.appendChild(noteCard);
      }
      emptyWrap.appendChild(emptyStack);
    }
    stage.replaceChildren(emptyWrap);
  }

  syncClearButton();

  if (!pulseFetchStarted && typeof window !== "undefined") {
    pulseFetchStarted = true;
    fetch(appendApiToken("/api/stats"), { cache: "default" })
      .then((res) => {
        if (!res.ok) {
          maybeReloadForStaleApiToken(res, "/api/stats");
          return null;
        }
        return res.json();
      })
      .then((data: { views?: unknown; visitors?: unknown } | null) => {
        const views = Number(data?.views || 0);
        const visitors = Number(data?.visitors || 0);
        if (
          Number.isFinite(views) &&
          Number.isFinite(visitors) &&
          (views > 0 || visitors > 0)
        ) {
          cachedPulse = { views, visitors };
          if (
            !signal.aborted &&
            !loading &&
            results.length === 0 &&
            query.trim().length === 0
          ) {
            renderStage();
          }
        } else {
          pulseFetchStarted = false;
        }
      })
      .catch(() => {
        pulseFetchStarted = false;
      });
  }

  if (
    urlQuery &&
    (urlQuery !== cachedSearchQuery || cachedSearchResults.length === 0)
  ) {
    syncSearchUrl(urlQuery);
    executeSearch(urlQuery);
  } else {
    renderStage();
  }

  // Auto-focus empty search input on mount without scrolling container
  if (query.trim().length === 0 && results.length === 0 && !hasPendingBrowseFocus()) {
    focusInputWithoutScroll();
  }

  return {
    destroy() {
      ac.abort();
      if (debounceTimer) {
        clearTimeout(debounceTimer);
        debounceTimer = null;
      }
      if (copyFeedbackTimer) {
        clearTimeout(copyFeedbackTimer);
        copyFeedbackTimer = null;
      }
      searchAbort?.abort();
      gridRenderAbort?.abort();
      container.replaceChildren();
    },
  };
}
