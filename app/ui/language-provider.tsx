"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useSyncExternalStore, type ReactNode } from "react";
import zhCN from "@/app/i18n/zh-CN.json";

export type Language = "en" | "zh-CN";
const STORAGE_KEY = "tidelight-language";
type LanguageContextValue = { language: Language; setLanguage: (language: Language) => void; translate: (source: string) => string };
const LanguageContext = createContext<LanguageContextValue>({ language: "en", setLanguage: () => {}, translate: (source) => source });
const messages = zhCN as Record<string, string>;
const messageTemplates = Object.entries(messages)
  .filter(([source]) => /\{[^}]+\}/.test(source))
  .sort(([a], [b]) => b.length - a.length)
  .map(([source, translated]) => {
    const parts = source.split(/(\{[^}]+\})/g);
    const pattern = parts.map((part) => {
      if (/^\{[^}]+\}$/.test(part)) {
        return "(.*?)";
      }
      return part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    }).join("");
    return { regex: new RegExp(`^${pattern}$`), translated };
  });
const watchedAttributes = ["aria-label", "aria-description", "placeholder", "title", "alt", "data-tooltip", "value"];

const pendingAttribute = "data-localization-pending";

export const localizeAfterHydration = {
  [pendingAttribute]: "",
  ref: (element: HTMLElement | null) => element?.removeAttribute(pendingAttribute),
};

function readLanguage(): Language {
  const cookieLanguage = document.cookie.split(";").some((part) => part.trim() === `${STORAGE_KEY}=zh-CN`)
    ? "zh-CN"
    : document.cookie.split(";").some((part) => part.trim() === `${STORAGE_KEY}=en`) ? "en" : null;
  if (cookieLanguage) return cookieLanguage;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (stored === "zh-CN" || stored === "en") return stored;
  } catch {
  }
  return "en";
}

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("tidelight:language-change", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("tidelight:language-change", callback);
  };
}

function normalized(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

function translateWithSpacing(source: string) {
  const key = normalized(source);
  let translated = messages[key];
  if (!translated) {
    for (const template of messageTemplates) {
      const match = key.match(template.regex);
      if (!match) continue;
      let capture = 0;
      translated = template.translated.replace(/\{[^}]+\}/g, () => match[++capture] ?? "");
      break;
    }
  }
  if (!translated || translated === key) return null;
  const leading = source.match(/^\s*/)?.[0] ?? "";
  const trailing = source.match(/\s*$/)?.[0] ?? "";
  return `${leading}${translated}${trailing}`;
}

export function LanguageProvider({ children, initialLanguage }: { children: ReactNode; initialLanguage: Language }) {
  const language = useSyncExternalStore<Language>(subscribe, readLanguage, () => initialLanguage);
  const textSources = useRef(new WeakMap<Text, string>());
  const appliedText = useRef(new WeakMap<Text, string>());
  const attributeSources = useRef(new WeakMap<Element, Map<string, string>>());
  const appliedAttributes = useRef(new WeakMap<Element, Map<string, string>>());

  const setLanguage = useCallback((next: Language) => {
    try { window.localStorage.setItem(STORAGE_KEY, next); } catch { }
    const hostname = window.location.hostname.toLowerCase();
    const sharedDomain = hostname === "tidelight.app" || hostname.endsWith(".tidelight.app") ? "; domain=.tidelight.app" : "";
    document.cookie = `${STORAGE_KEY}=${next}; path=/; max-age=31536000; samesite=lax${sharedDomain}`;
    window.dispatchEvent(new Event("tidelight:language-change"));
  }, []);

  useEffect(() => {
    let observer: MutationObserver | null = null;
    const timer = window.setTimeout(() => {
    document.documentElement.lang = language;
    document.documentElement.dataset.language = language;
    const englishTitle = "Tidelight — See the signal between sessions";
    const chineseTitle = "Tidelight — 看清交易时段之间的市场信号";
    if (document.title === englishTitle || document.title === chineseTitle) {
      document.title = language === "zh-CN" ? chineseTitle : englishTitle;
    }
    const description = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const englishDescription = "An after-hours research desk for tokenized US equities. Follow market events with clear context, scenarios, and sources.";
    const chineseDescription = "面向代币化美股的市场研究工作台。沿着市场事件、证据、影响敞口和情景，做出更清晰的判断。";
    if (description && (description.content === englishDescription || description.content === chineseDescription)) {
      description.content = language === "zh-CN" ? chineseDescription : englishDescription;
    }

    const translateText = (node: Text) => {
      const current = node.nodeValue ?? "";
      const applied = appliedText.current.get(node);
      let source = textSources.current.get(node);
      if (applied !== undefined && current !== applied) {
        source = current;
        textSources.current.set(node, current);
        appliedText.current.delete(node);
      } else if (source === undefined) {
        source = current;
        textSources.current.set(node, current);
      }
      if (language === "en") {
        if (applied !== undefined && current === applied && source !== current) node.nodeValue = source;
        appliedText.current.delete(node);
        return;
      }
      const translated = translateWithSpacing(source);
      if (translated && translated !== current) {
        node.nodeValue = translated;
        appliedText.current.set(node, translated);
      }
    };

    const getAttrMap = (weakMap: WeakMap<Element, Map<string, string>>, element: Element) => {
      let map = weakMap.get(element);
      if (!map) { map = new Map(); weakMap.set(element, map); }
      return map;
    };
    const translateAttributes = (element: Element) => {
      const textInput = element instanceof HTMLInputElement && !["button", "submit", "reset"].includes(element.type);
      for (const name of watchedAttributes) {
        if (name === "value" && (!(element instanceof HTMLInputElement) || textInput || element.hasAttribute("name"))) continue;
        if (textInput && !["aria-label", "aria-description", "title"].includes(name)) continue;
        if (!element.hasAttribute(name)) continue;
        const current = element.getAttribute(name) ?? "";
        const sources = getAttrMap(attributeSources.current, element);
        const applied = getAttrMap(appliedAttributes.current, element);
        let source = sources.get(name);
        if (applied.has(name) && current !== applied.get(name)) {
          source = current;
          sources.set(name, current);
          applied.delete(name);
        } else if (source === undefined) {
          source = current;
          sources.set(name, current);
        }
        if (language === "en") {
          if (applied.has(name) && current === applied.get(name) && source !== current) element.setAttribute(name, source);
          applied.delete(name);
        } else {
          const translated = messages[normalized(source)];
          if (translated && translated !== current) {
            element.setAttribute(name, translated);
            applied.set(name, translated);
          }
        }
      }
    };

    const localizeTree = (root: Node) => {
      const element = root instanceof Element ? root : root.parentElement;
      if (element?.closest(`[${pendingAttribute}]`)) return;
      if (root instanceof Text) {
        if (!root.parentElement?.closest("script,style,pre,code,textarea")) translateText(root);
        return;
      }
      if (!(root instanceof Element || root instanceof Document)) return;
      if (root instanceof Element && root.closest("script,style,pre,code,textarea")) return;
      if (root instanceof Element) translateAttributes(root);
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
        acceptNode: node => node instanceof Element && node.hasAttribute(pendingAttribute)
          ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
      });
      let current = walker.nextNode();
      while (current) {
        if (current instanceof Text) {
          if (!current.parentElement?.closest("script,style,pre,code,textarea")) translateText(current);
        } else if (current instanceof Element) translateAttributes(current);
        current = walker.nextNode();
      }
    };

    localizeTree(document.body);
    observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "characterData" && record.target instanceof Text) localizeTree(record.target);
        else if (record.type === "attributes" && record.target instanceof Element) {
          if (record.attributeName === pendingAttribute) localizeTree(record.target);
          else if (!record.target.closest(`[${pendingAttribute}]`)) translateAttributes(record.target);
        }
        else for (const node of record.addedNodes) localizeTree(node);
      }
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...watchedAttributes, pendingAttribute] });
    }, 250);
    return () => {
      window.clearTimeout(timer);
      observer?.disconnect();
    };
  }, [language]);

  const translate = useCallback((source: string) => language === "zh-CN" ? translateWithSpacing(source) ?? source : source, [language]);
  const value = useMemo<LanguageContextValue>(() => ({ language, setLanguage, translate }), [language, setLanguage, translate]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  return useContext(LanguageContext);
}

export function LanguageToggle({ className = "" }: { className?: string }) {
  const { language, setLanguage } = useLanguage();
  const next: Language = language === "en" ? "zh-CN" : "en";
  const abbreviation = language === "en" ? "中文" : "EN";
  const description = language === "en" ? "Switch to Simplified Chinese" : "切换为英文";
  return <button type="button" className={className} aria-label={`${abbreviation} — ${description}`} title={description} onClick={() => setLanguage(next)}>{abbreviation}</button>;
}

export function LanguagePicker() {
  const { language, setLanguage } = useLanguage();
  return <div className="language-choice" role="group" aria-label={language === "zh-CN" ? "语言" : "Language"}>
    <button type="button" className={language === "en" ? "selected" : ""} aria-pressed={language === "en"} onClick={() => setLanguage("en")}>English</button>
    <button type="button" className={language === "zh-CN" ? "selected" : ""} aria-pressed={language === "zh-CN"} onClick={() => setLanguage("zh-CN")}>简体中文</button>
  </div>;
}
