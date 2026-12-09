import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { PublicIdentityPayload } from '../../shared/types';
import { apiRequest } from '../lib/api';

interface PublicIdentityContextValue {
  identity: PublicIdentityPayload | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

const PublicIdentityContext = createContext<PublicIdentityContextValue | null>(null);

const HEX_COLOR_RX = /^#[0-9A-Fa-f]{6}$/;

function applyThemeAndFavicon(identity: PublicIdentityPayload | null): void {
  if (typeof document === 'undefined' || !identity) return;

  const root = document.documentElement;
  const primary = HEX_COLOR_RX.test(identity.website.primaryColor)
    ? identity.website.primaryColor
    : '#0B1F3A';
  const accent = HEX_COLOR_RX.test(identity.website.accentColor)
    ? identity.website.accentColor
    : '#1D4ED8';

  root.style.setProperty('--school-primary', primary);
  root.style.setProperty('--school-accent', accent);
  root.style.setProperty(
    '--school-gradient',
    `linear-gradient(115deg, ${primary} 0%, ${accent} 65%, #38BDF8 100%)`
  );

  // Sync dynamic favicon with cache-busting query (?v=...)
  const faviconUrl = identity.school.faviconUrl;
  const upsertIconLink = (rel: string, href: string | null) => {
    const existing = document.querySelector<HTMLLinkElement>(`link[rel="${rel}"][data-zenpro-favicon="true"]`);
    if (!href) {
      if (existing) existing.remove();
      return;
    }
    let link = existing || document.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
    if (!link) {
      link = document.createElement('link');
      link.rel = rel;
      document.head.appendChild(link);
    }
    link.setAttribute('data-zenpro-favicon', 'true');
    link.type = 'image/png';
    link.href = href;
  };

  upsertIconLink('icon', faviconUrl);
  upsertIconLink('shortcut icon', faviconUrl);
}

export function PublicIdentityProvider({ children }: { children: React.ReactNode }) {
  const [identity, setIdentity] = useState<PublicIdentityPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      setError(null);
      const data = await apiRequest<PublicIdentityPayload>('/api/v1/public/identity');
      setIdentity(data);
      applyThemeAndFavicon(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load school identity');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    applyThemeAndFavicon(identity);
  }, [identity]);

  return (
    <PublicIdentityContext.Provider value={{ identity, loading, error, reload }}>
      {children}
    </PublicIdentityContext.Provider>
  );
}

export function usePublicIdentity(): PublicIdentityContextValue {
  const ctx = useContext(PublicIdentityContext);
  if (!ctx) {
    throw new Error('usePublicIdentity must be used inside PublicIdentityProvider');
  }
  return ctx;
}
