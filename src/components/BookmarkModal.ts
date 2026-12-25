import { t } from "../i18n";
import { icons } from "../icons";
import { copyTextWithFallback, escapeHtml } from "../utils";
import { shouldShowDomainMoveCard } from "./DomainMoveCard";

export const BOOKMARK_PAGE_HOST = "goodwill2008.loc.cc";
export const BOOKMARK_PAGE_URL = "https://goodwill2008.loc.cc";
export const GUIDE_MODAL_DISMISSED_KEY = "guide_modal_dismissed";

let dismissedInSession = false;

function isPreviewGuideForced(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return new URLSearchParams(window.location.search).get("previewGuide") === "1";
  } catch {
    return false;
  }
}

function isBrowseRoute(pathname: string): boolean {
  return (
    pathname === "/" ||
    pathname === "/rankings" ||
    pathname === "/search" ||
    pathname === "/history" ||
    pathname === "/saved" ||
    pathname === "/watch-later"
  );
}

export function shouldShowBookmarkModal(pathname: string): boolean {
  if (typeof window === "undefined" || dismissedInSession) return false;
  if (pathname.startsWith("/player/") || !isBrowseRoute(pathname)) return false;
  if (isPreviewGuideForced()) return true;
  if (shouldShowDomainMoveCard()) return false;
  try {
    if (window.localStorage?.getItem(GUIDE_MODAL_DISMISSED_KEY) === "1") {
      return false;
    }
  } catch {}
  return true;
}

export function markBookmarkModalDismissed(): void {
  dismissedInSession = true;
  if (isPreviewGuideForced()) return;
  try {
    window.localStorage?.setItem(GUIDE_MODAL_DISMISSED_KEY, "1");
  } catch {}
}

export interface BookmarkModalController {
  destroy: () => void;
}

export function openBookmarkModal(
  onClose?: () => void
): BookmarkModalController {
  const ac = new AbortController();
  const { signal } = ac;
  let copyTimer: ReturnType<typeof setTimeout> | null = null;

  const backdrop = document.createElement("div");
  backdrop.className = "modal-backdrop";

  const panel = document.createElement("div");
  panel.className = "modal-panel sync-modal-panel guide-modal-panel";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-label", t("guide.title"));
  backdrop.appendChild(panel);
  document.body.appendChild(backdrop);

  const header = document.createElement("div");
  header.className = "sync-modal-header";

  const titleWrap = document.createElement("div");
  titleWrap.className = "sync-modal-title-wrap";

  const h3 = document.createElement("h3");
  h3.className = "sync-modal-heading";
  h3.innerHTML = icons.compass("sync-modal-heading-icon", 17);
  const h3Title = document.createElement("span");
  h3Title.textContent = t("guide.title");
  h3.append(h3Title);

  const subtitle = document.createElement("p");
  subtitle.className = "sync-modal-subheading";
  subtitle.textContent = t("guide.subtitle");
  titleWrap.append(h3, subtitle);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "sync-modal-close";
  closeBtn.setAttribute("aria-label", t("guide.closeAria"));
  closeBtn.tabIndex = 0;
  closeBtn.innerHTML = icons.x("sync-modal-close-icon", 16, 2);

  header.append(titleWrap, closeBtn);

  const body = document.createElement("div");
  body.className = "sync-modal-body guide-modal-body no-scrollbar";

  const desc = document.createElement("p");
  desc.className = "guide-modal-desc";
  desc.textContent = t("guide.desc");

  const urlBox = document.createElement("div");
  urlBox.className = "guide-url-box";

  const urlLink = document.createElement("a");
  urlLink.className = "guide-url-link";
  urlLink.href = BOOKMARK_PAGE_URL;
  urlLink.target = "_blank";
  urlLink.rel = "noopener noreferrer";
  urlLink.tabIndex = 0;
  urlLink.setAttribute("aria-label", t("guide.openAria"));
  urlLink.innerHTML = `<span class="guide-url-link-inner"><span class="guide-url-text">${escapeHtml(
    BOOKMARK_PAGE_HOST
  )}</span>${icons.externalLink("guide-url-ext-icon", 13)}</span>`;

  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className = "guide-copy-btn";
  copyBtn.tabIndex = 0;
  copyBtn.setAttribute("aria-label", t("guide.copyAria"));
  copyBtn.innerHTML = `<span class="guide-copy-btn-inner">${icons.copy(
    "",
    14
  )}<span>${escapeHtml(t("guide.copy"))}</span></span>`;

  urlBox.append(urlLink, copyBtn);

  const dismissBtn = document.createElement("button");
  dismissBtn.type = "button";
  dismissBtn.className = "move-action-btn move-action-btn--primary guide-dismiss-btn";
  dismissBtn.tabIndex = 0;
  dismissBtn.innerHTML = `<span class="sync-action-btn-inner">${escapeHtml(
    t("guide.dismiss")
  )}</span>`;

  body.append(desc, urlBox, dismissBtn);
  panel.append(header, body);

  const destroy = () => {
    ac.abort();
    if (copyTimer !== null) {
      clearTimeout(copyTimer);
      copyTimer = null;
    }
    backdrop.remove();
  };

  const handleClose = () => {
    markBookmarkModalDismissed();
    destroy();
    onClose?.();
  };

  copyBtn.addEventListener(
    "click",
    () => {
      void copyTextWithFallback(BOOKMARK_PAGE_URL).then((ok) => {
        if (!ok || signal.aborted) return;
        copyBtn.classList.add("is-copied");
        copyBtn.setAttribute("aria-label", t("guide.copied"));
        copyBtn.innerHTML = `<span class="guide-copy-btn-inner">${icons.check(
          "",
          14
        )}<span>${escapeHtml(t("guide.copied"))}</span></span>`;
        if (copyTimer !== null) clearTimeout(copyTimer);
        copyTimer = setTimeout(() => {
          copyTimer = null;
          if (signal.aborted) return;
          copyBtn.classList.remove("is-copied");
          copyBtn.setAttribute("aria-label", t("guide.copyAria"));
          copyBtn.innerHTML = `<span class="guide-copy-btn-inner">${icons.copy(
            "",
            14
          )}<span>${escapeHtml(t("guide.copy"))}</span></span>`;
        }, 1800);
      });
    },
    { signal }
  );

  backdrop.addEventListener("click", handleClose, { signal });
  panel.addEventListener("click", (e) => e.stopPropagation(), { signal });
  closeBtn.addEventListener("click", handleClose, { signal });
  dismissBtn.addEventListener("click", handleClose, { signal });

  window.addEventListener(
    "keydown",
    (e: KeyboardEvent) => {
      if (
        e.key === "Escape" ||
        e.keyCode === 10009 ||
        e.key === "XF86Back"
      ) {
        e.preventDefault();
        e.stopImmediatePropagation();
        handleClose();
      }
    },
    { signal }
  );

  requestAnimationFrame(() => {
    if (!signal.aborted) {
      dismissBtn.focus({ preventScroll: true });
    }
  });

  return { destroy };
}
