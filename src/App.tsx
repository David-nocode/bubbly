import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Analytics } from '@vercel/analytics/react';
import { User } from 'firebase/auth';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Check,
  ChevronDown,
  Loader2,
  X,
} from 'lucide-react';
import { BubbleGunCanvas } from './components/BubbleGunCanvas';
import { FeatureOverlay } from './components/FeatureOverlay';
import { GoogleSheetModal } from './components/GoogleSheetModal';
import {
  GradientThemeId,
  PRODUCT_FEATURES,
  PRODUCT_GRADIENTS,
} from './data/features';
import {
  appendWaitlistEntries,
  ConnectedSpreadsheet,
  createWaitlistSpreadsheet,
  extractSpreadsheetId,
  fetchWaitlistRows,
  getCachedAccessToken,
  initGoogleAuth,
  inspectSpreadsheet,
  signInWithGoogleForSheets,
  signOutGoogle,
  WaitlistEntryInput,
  WaitlistSheetRow,
} from './lib/googleSheets';

const CONNECTED_SHEET_STORAGE_KEY = 'bubbly_connected_sheet_meta';
const AMOUNT_OPTIONS = ['250', '275', '300', '325', '350', '375', '400'];

type InlineWaitlistStep = 'idle' | 'name' | 'email' | 'phone' | 'amount' | 'done';

interface CustomerInputItem {
  id: string;
  label: string;
  value: string;
}

export default function App() {
  const [selectedGradient, setSelectedGradient] =
    useState<GradientThemeId>('red-pink');

  // Inline Hero Waitlist Stepper state
  const [inlineStep, setInlineStep] = useState<InlineWaitlistStep>('idle');
  const [inlineName, setInlineName] = useState('');
  const [inlineEmail, setInlineEmail] = useState('');
  const [inlinePhone, setInlinePhone] = useState('');
  const [inlineAmount, setInlineAmount] = useState('250');
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [inlineSubmitting, setInlineSubmitting] = useState(false);
  const [capturedInputs, setCapturedInputs] = useState<CustomerInputItem[]>([]);
  const [expandedInputId, setExpandedInputId] = useState<string | null>(null);
  const inlineSessionRef = useRef(0);
  const inlineInputRef = useRef<HTMLInputElement | null>(null);
  const inlineSelectRef = useRef<HTMLSelectElement | null>(null);

  // Feature Overlay state
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [activeFeatureIndex, setActiveFeatureIndex] = useState(0);
  const [openDirectlyToBuy, setOpenDirectlyToBuy] = useState(false);

  // Google Sheets / Auth state
  const [sheetModalOpen, setSheetModalOpen] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [connectedSheet, setConnectedSheet] = useState<ConnectedSpreadsheet | null>(
    () => {
      try {
        const raw = localStorage.getItem(CONNECTED_SHEET_STORAGE_KEY);
        return raw ? (JSON.parse(raw) as ConnectedSpreadsheet) : null;
      } catch {
        return null;
      }
    },
  );
  const [sheetRows, setSheetRows] = useState<WaitlistSheetRow[]>([]);
  const [isLoadingRows, setIsLoadingRows] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [queuedEntries, setQueuedEntries] = useState<WaitlistEntryInput[]>([]);

  const persistConnectedSheet = useCallback((sheet: ConnectedSpreadsheet | null) => {
    setConnectedSheet(sheet);
    try {
      if (sheet) {
        localStorage.setItem(CONNECTED_SHEET_STORAGE_KEY, JSON.stringify(sheet));
      } else {
        localStorage.removeItem(CONNECTED_SHEET_STORAGE_KEY);
      }
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }, []);

  const loadRows = useCallback(
    async (token: string, sheet: ConnectedSpreadsheet) => {
      setIsLoadingRows(true);
      setSheetError(null);
      try {
        const rows = await fetchWaitlistRows(token, sheet);
        setSheetRows(rows);
      } catch (err: unknown) {
        const e = err as Error & { status?: number };
        if (e.status === 401) {
          setSheetError('Your Google session expired. Please sign in again.');
        } else {
          setSheetError(e.message || 'Could not load Google Sheet rows.');
        }
      } finally {
        setIsLoadingRows(false);
      }
    },
    [],
  );

  useEffect(() => {
    const unsubscribe = initGoogleAuth(
      (signedInUser, accessToken) => {
        setUser(signedInUser);
        if (connectedSheet) {
          loadRows(accessToken, connectedSheet);
        }
      },
      () => {
        setUser(null);
        setSheetRows([]);
      },
    );
    return unsubscribe;
  }, [connectedSheet, loadRows]);

  // Owner-only Sheet Manager access via ?sheets=admin or Ctrl/Cmd+Shift+S (invisible to visitors)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('sheets') === 'admin') {
      setSheetModalOpen(true);
    }
    const handleOwnerKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        setSheetModalOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', handleOwnerKey);
    return () => window.removeEventListener('keydown', handleOwnerKey);
  }, []);

  const handleGoogleSignIn = useCallback(async () => {
    setIsSigningIn(true);
    setAuthNotice(null);
    setSheetError(null);
    try {
      const { user: signedInUser, accessToken } =
        await signInWithGoogleForSheets();
      setUser(signedInUser);
      if (connectedSheet) {
        await loadRows(accessToken, connectedSheet);
      }
    } catch (err: unknown) {
      const e = err as Error;
      setAuthNotice(
        e.message ||
          'Sign-in was cancelled or blocked. Please allow pop-ups and try again.',
      );
    } finally {
      setIsSigningIn(false);
    }
  }, [connectedSheet, loadRows]);

  const handleGoogleSignOut = useCallback(async () => {
    await signOutGoogle();
    setUser(null);
    setSheetRows([]);
  }, []);

  const handleCreateDefaultSheet =
    useCallback(async (): Promise<ConnectedSpreadsheet | null> => {
      const token = getCachedAccessToken();
      if (!token) {
        setSheetError('Please sign in with Google first.');
        return null;
      }
      setSheetError(null);
      try {
        const sheet = await createWaitlistSpreadsheet(token);
        persistConnectedSheet(sheet);
        setSheetRows([]);
        return sheet;
      } catch (err: unknown) {
        const e = err as Error;
        setSheetError(e.message || 'Failed to create Google Sheet.');
        return null;
      }
    }, [persistConnectedSheet]);

  const handleLinkSheetId = useCallback(
    async (urlOrId: string) => {
      const token = getCachedAccessToken();
      if (!token) {
        setSheetError('Please sign in with Google first.');
        return;
      }
      const id = extractSpreadsheetId(urlOrId);
      if (!id) {
        setSheetError('Please paste a valid Google Sheets URL or Spreadsheet ID.');
        return;
      }
      setSheetError(null);
      try {
        const sheet = await inspectSpreadsheet(token, id);
        persistConnectedSheet(sheet);
        await loadRows(token, sheet);
      } catch (err: unknown) {
        const e = err as Error;
        setSheetError(e.message || 'Could not access that Google Sheet.');
      }
    },
    [loadRows, persistConnectedSheet],
  );

  const handleRefreshRows = useCallback(async () => {
    const token = getCachedAccessToken();
    if (!token || !connectedSheet) return;
    await loadRows(token, connectedSheet);
  }, [connectedSheet, loadRows]);

  const handleSyncQueuedEntries = useCallback(async () => {
    const token = getCachedAccessToken();
    if (!token || !connectedSheet || queuedEntries.length === 0) return;
    setSheetError(null);
    try {
      await appendWaitlistEntries(token, connectedSheet, queuedEntries);
      setQueuedEntries([]);
      await loadRows(token, connectedSheet);
    } catch (err: unknown) {
      const e = err as Error;
      setSheetError(e.message || 'Failed to save queued entries.');
    }
  }, [connectedSheet, loadRows, queuedEntries]);

  const handleSubmitWaitlist = useCallback(
    async (
      entry: WaitlistEntryInput,
    ): Promise<{
      savedToSheet: boolean;
      sheetUrl?: string;
      errorMessage?: string;
    }> => {
      if (entry.exploredFeature !== 'Hero Waitlist') {
        const prefix = `modal-${Date.now()}`;
        const modalItems: CustomerInputItem[] = [
          { id: `${prefix}-name`, label: 'Your name', value: entry.name },
          { id: `${prefix}-email`, label: 'Your email', value: entry.email },
          { id: `${prefix}-phone`, label: 'Phone number', value: entry.phone },
          { id: `${prefix}-amount`, label: 'Amount', value: entry.worthAmount },
        ];
        setCapturedInputs((prev) => [...prev, ...modalItems]);
        setExpandedInputId(`${prefix}-amount`);
      }

      // Primary path: POST to /api/waitlist (Vercel serverless / Express route -> Google Apps Script)
      let webhookError: string | undefined;
      try {
        const res = await fetch('/api/waitlist', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(entry),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          code?: string;
        };

        if (res.ok && data.ok) {
          return { savedToSheet: true };
        }

        if (res.status === 400) {
          return {
            savedToSheet: false,
            errorMessage: data.error || 'Please check your waitlist details.',
          };
        }

        if (data.code === 'WEBHOOK_NOT_CONFIGURED') {
          webhookError =
            'Waitlist endpoint is not connected to your Google Sheet yet.';
        } else {
          setQueuedEntries((prev) => [...prev, entry]);
          return {
            savedToSheet: false,
            errorMessage:
              data.error ||
              `Could not save to Google Sheet (HTTP ${res.status}).`,
          };
        }
      } catch {
        webhookError = 'Could not reach /api/waitlist to save your entry.';
      }

      const token = getCachedAccessToken();

      if (token && connectedSheet) {
        try {
          await appendWaitlistEntries(token, connectedSheet, [entry]);
          await loadRows(token, connectedSheet);
          return {
            savedToSheet: true,
            sheetUrl: connectedSheet.spreadsheetUrl,
          };
        } catch (err: unknown) {
          const e = err as Error;
          setQueuedEntries((prev) => [...prev, entry]);
          return {
            savedToSheet: false,
            errorMessage:
              e.message || 'Could not append to Google Sheet; entry queued.',
          };
        }
      }

      if (token && !connectedSheet) {
        try {
          const newSheet = await createWaitlistSpreadsheet(token);
          persistConnectedSheet(newSheet);
          await appendWaitlistEntries(token, newSheet, [entry]);
          await loadRows(token, newSheet);
          return {
            savedToSheet: true,
            sheetUrl: newSheet.spreadsheetUrl,
          };
        } catch (err: unknown) {
          const e = err as Error;
          setQueuedEntries((prev) => [...prev, entry]);
          return {
            savedToSheet: false,
            errorMessage: e.message || 'Could not create Google Sheet; entry queued.',
          };
        }
      }

      // Not configured yet: keep queued in memory and report why it wasn't saved
      setQueuedEntries((prev) => [...prev, entry]);
      return {
        savedToSheet: false,
        errorMessage: webhookError,
      };
    },
    [connectedSheet, loadRows, persistConnectedSheet],
  );

  useEffect(() => {
    if (
      inlineStep === 'name' ||
      inlineStep === 'email' ||
      inlineStep === 'phone'
    ) {
      inlineInputRef.current?.focus();
    } else if (inlineStep === 'amount') {
      inlineSelectRef.current?.focus();
    }
  }, [inlineStep]);

  const resetInlineWaitlist = useCallback(() => {
    setInlineStep('idle');
    setInlineError(null);
  }, []);

  const handleInlineBack = useCallback(() => {
    setInlineError(null);
    setInlineStep((prev) => {
      if (prev === 'email') return 'name';
      if (prev === 'phone') return 'email';
      if (prev === 'amount') return 'phone';
      return 'idle';
    });
  }, []);

  const recordCustomerInput = useCallback(
    (key: string, label: string, value: string) => {
      const id = `${inlineSessionRef.current}-${key}`;
      setCapturedInputs((prev) => {
        const filtered = prev.filter((item) => item.id !== id);
        return [...filtered, { id, label, value }];
      });
      setExpandedInputId(id);
    },
    [],
  );

  const handleInlineStepSubmit = useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      setInlineError(null);

      if (inlineStep === 'name') {
        const trimmedName = inlineName.trim();
        if (trimmedName.length < 2) {
          setInlineError('Please enter your full name.');
          return;
        }
        recordCustomerInput('name', 'Your name', trimmedName);
        setInlineStep('email');
        return;
      }

      if (inlineStep === 'email') {
        const trimmedEmail = inlineEmail.trim();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
          setInlineError('Please enter a valid email address.');
          return;
        }
        recordCustomerInput('email', 'Your email', trimmedEmail);
        setInlineStep('phone');
        return;
      }

      if (inlineStep === 'phone') {
        const trimmedPhone = inlinePhone.trim();
        const normalizedPhone = trimmedPhone.replace(/[\s\-()]/g, '');
        if (!/^(?:0[0-9]{9}|\+?233[0-9]{9})$/.test(normalizedPhone)) {
          setInlineError('Enter a Ghana phone (e.g. 024 123 4567).');
          return;
        }
        recordCustomerInput('phone', 'Phone number', trimmedPhone);
        setInlineStep('amount');
        return;
      }

      if (inlineStep === 'amount') {
        const chosenGradient =
          PRODUCT_GRADIENTS.find((g) => g.id === selectedGradient) ||
          PRODUCT_GRADIENTS[0];
        const amountLabel = `GH₵${inlineAmount}`;
        recordCustomerInput('amount', 'Amount', amountLabel);
        const entry: WaitlistEntryInput = {
          name: inlineName.trim(),
          email: inlineEmail.trim(),
          phone: inlinePhone.trim(),
          worthAmount: amountLabel,
          preferredFinish: chosenGradient.name,
          exploredFeature: 'Hero Waitlist',
        };
        setInlineSubmitting(true);
        try {
          const result = await handleSubmitWaitlist(entry);
          if (!result.savedToSheet && result.errorMessage) {
            setInlineError(result.errorMessage);
            return;
          }
          inlineSessionRef.current += 1;
          setInlineStep('done');
        } finally {
          setInlineSubmitting(false);
        }
      }
    },
    [
      handleSubmitWaitlist,
      inlineAmount,
      inlineEmail,
      inlineName,
      inlinePhone,
      inlineStep,
      recordCustomerInput,
      selectedGradient,
    ],
  );

  const openFeature = (index: number, goToBuy = false) => {
    setActiveFeatureIndex(index);
    setOpenDirectlyToBuy(goToBuy);
    setOverlayOpen(true);
  };

  return (
    <div className="h-dvh overflow-hidden flex flex-col justify-between bg-[#EBE9E4] text-[#161513] selection:bg-[#161513] selection:text-[#F5F3EE]">
      {/* Minimal Top Bar + Captured Customer Inputs Directly Under "Bubbly" Logo */}
      <header className="relative z-30 w-full px-4 sm:px-6 md:px-10 py-2.5 sm:py-3.5 flex items-center justify-start shrink-0">
        <div className="relative inline-flex flex-col items-start">
          <a
            href="#top"
            className="font-serif text-2xl md:text-[26px] tracking-tight text-[#161513] whitespace-nowrap shrink-0"
          >
            Bubbly
          </a>

          {capturedInputs.length > 0 && (
            <div
              aria-label="Submitted customer inputs"
              className="absolute top-full left-0 mt-1 w-36 sm:w-60 max-h-16 sm:max-h-36 overflow-y-auto flex flex-col items-start gap-0.5"
            >
              {capturedInputs.map((item) => {
                const isExpanded = item.id === expandedInputId;
                return isExpanded ? (
                  <div
                    key={item.id}
                    className="w-full text-left text-xs font-medium text-[#161513] truncate tabular-nums"
                  >
                    {item.value}
                  </div>
                ) : (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setExpandedInputId(item.id)}
                    className="w-full text-left text-[10px] leading-tight text-[#161513]/50 hover:text-[#161513] transition-colors truncate tabular-nums"
                  >
                    {item.value}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </header>

      {/* Main Hero Viewport */}
      <main
        id="top"
        className="relative flex-1 flex flex-col justify-between px-4 sm:px-6 md:px-10 pt-0 sm:pt-1 pb-3 sm:pb-5 min-h-0"
      >
        {/* Editorial Centerpiece: 3D Model In Front Of "Bubbly" Hero Text */}
        <section
          aria-label="Bubbly 3D Product Showcase"
          className="relative flex-1 flex flex-col items-center justify-center min-h-0 pt-2 sm:pt-4"
        >
          {/* Join Waitlist Button -> In-Place Input Field (Position Unchanged, Guide Text Left-Aligned On Top) */}
          <div className="relative z-20 mb-2 h-8 flex items-center justify-center">
            {inlineStep === 'idle' ? (
              <button
                type="button"
                onClick={() => {
                  setInlineError(null);
                  setInlineStep('name');
                }}
                className="h-8 px-4 bg-[#161513] text-[#F5F3EE] text-xs font-medium tracking-wide hover:bg-[#2B2926] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <span>Join Waitlist</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            ) : inlineStep === 'done' ? (
              <div className="relative h-8 pl-3 pr-1.5 bg-[#161513] text-[#F5F3EE] text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap shrink-0">
                <span className="absolute bottom-full left-0 mb-1.5 text-[11px] font-medium text-[#161513]/80 whitespace-nowrap pointer-events-none">
                  Waitlist confirmed
                </span>
                <Check className="h-3.5 w-3.5 shrink-0" />
                <span>
                  On the list, {inlineName.trim().split(' ')[0] || 'friend'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setInlineName('');
                    setInlineEmail('');
                    setInlinePhone('');
                    setInlineAmount('250');
                    setInlineStep('idle');
                  }}
                  aria-label="Close confirmation"
                  className="h-6 w-6 inline-flex items-center justify-center text-[#F5F3EE]/70 hover:text-[#F5F3EE] transition-colors"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <form
                onSubmit={handleInlineStepSubmit}
                noValidate
                className="relative h-8 inline-flex items-stretch bg-[#F5F3EE] border border-[#161513] text-[#161513]"
              >
                <span className="absolute bottom-full left-0 mb-1.5 text-[11px] font-medium text-[#161513]/80 whitespace-nowrap pointer-events-none text-left">
                  {inlineStep === 'name' && 'Step 1 of 4 · Your name'}
                  {inlineStep === 'email' && 'Step 2 of 4 · Your email'}
                  {inlineStep === 'phone' && 'Step 3 of 4 · Phone number'}
                  {inlineStep === 'amount' &&
                    "Step 4 of 4 · I'd pay this much for it"}
                </span>

                {inlineStep !== 'name' && (
                  <button
                    type="button"
                    onClick={handleInlineBack}
                    aria-label="Previous input"
                    className="w-7 h-full inline-flex items-center justify-center border-r border-[#161513]/15 text-[#161513]/65 hover:text-[#161513] hover:bg-[#EBE9E4] transition-colors shrink-0"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                  </button>
                )}

                {inlineStep === 'name' && (
                  <input
                    ref={inlineInputRef}
                    type="text"
                    value={inlineName}
                    onChange={(e) => {
                      setInlineName(e.target.value);
                      if (inlineError) setInlineError(null);
                    }}
                    placeholder="Full name"
                    aria-label="Full name"
                    className="h-full w-36 sm:w-52 px-2.5 bg-transparent text-xs text-[#161513] placeholder:text-[#161513]/45 focus:outline-none"
                  />
                )}

                {inlineStep === 'email' && (
                  <input
                    ref={inlineInputRef}
                    type="email"
                    value={inlineEmail}
                    onChange={(e) => {
                      setInlineEmail(e.target.value);
                      if (inlineError) setInlineError(null);
                    }}
                    placeholder="Email address"
                    aria-label="Email address"
                    className="h-full w-36 sm:w-52 px-2.5 bg-transparent text-xs text-[#161513] placeholder:text-[#161513]/45 focus:outline-none"
                  />
                )}

                {inlineStep === 'phone' && (
                  <input
                    ref={inlineInputRef}
                    type="tel"
                    value={inlinePhone}
                    onChange={(e) => {
                      setInlinePhone(e.target.value);
                      if (inlineError) setInlineError(null);
                    }}
                    placeholder="Phone (e.g. 024 123 4567)"
                    aria-label="Ghana phone number"
                    className="h-full w-36 sm:w-52 px-2.5 bg-transparent text-xs text-[#161513] placeholder:text-[#161513]/45 tabular-nums focus:outline-none"
                  />
                )}

                {inlineStep === 'amount' && (
                  <div className="relative h-full w-32 sm:w-40 inline-flex items-center">
                    <select
                      ref={inlineSelectRef}
                      value={inlineAmount}
                      onChange={(e) => setInlineAmount(e.target.value)}
                      aria-label="Select amount in Cedis"
                      className="h-full w-full appearance-none pl-2.5 pr-9 bg-transparent text-xs font-medium text-[#161513] tabular-nums focus:outline-none cursor-pointer"
                    >
                      {AMOUNT_OPTIONS.map((amt) => (
                        <option key={amt} value={amt}>
                          GH₵{amt}
                        </option>
                      ))}
                    </select>
                    <ChevronDown
                      className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#161513]/75"
                      aria-hidden="true"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={inlineSubmitting}
                  aria-label={
                    inlineStep === 'amount' ? 'Save waitlist entry' : 'Next'
                  }
                  className="h-full px-2.5 bg-[#161513] text-[#F5F3EE] hover:bg-[#2B2926] disabled:opacity-50 transition-colors inline-flex items-center justify-center gap-1 text-xs font-medium whitespace-nowrap shrink-0"
                >
                  {inlineSubmitting ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : inlineStep === 'amount' ? (
                    <>
                      <span>{user && connectedSheet ? 'Save' : 'Join'}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </>
                  ) : (
                    <ArrowRight className="h-3.5 w-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={resetInlineWaitlist}
                  aria-label="Cancel waitlist input"
                  className="w-7 h-full inline-flex items-center justify-center border-l border-[#161513]/15 text-[#161513]/55 hover:text-[#161513] hover:bg-[#EBE9E4] transition-colors shrink-0"
                >
                  <X className="h-3 w-3" />
                </button>

                {inlineError && (
                  <p
                    role="alert"
                    className="absolute top-full left-0 mt-1 px-2 py-0.5 bg-[#EBE9E4] border border-red-700/25 text-[11px] font-medium text-red-700 w-max max-w-[min(86vw,340px)] leading-snug pointer-events-none text-left"
                  >
                    {inlineError}
                  </p>
                )}
              </form>
            )}
          </div>

          {/* Centered Stack: Giant "Bubbly" Wordmark Behind + Interactive 3D Gun In Front */}
          <div className="relative w-full max-w-5xl mx-auto flex flex-col items-center pb-[95px] sm:pb-[125px] lg:pb-[145px]">
            {/* Hero Text "Bubbly" Behind the 3D Model */}
            <h1
              className="relative z-0 select-none text-center font-serif font-normal leading-[0.86] tracking-[-0.03em] text-[#161513] text-[clamp(4.25rem,17vw,12.5rem)]"
              aria-label="Bubbly"
            >
              Bubbly
            </h1>

            {/* Three.js 3D Bubble Gun Canvas Positioned IN FRONT OF Lower Half of "Bubbly" */}
            <div className="absolute left-0 right-0 top-[-8px] sm:top-[6px] lg:top-[22px] z-10 flex justify-center">
              <div className="w-full h-[210px] sm:h-[290px] lg:h-[340px] max-w-3xl">
                <BubbleGunCanvas
                  gradientTheme={selectedGradient}
                  resetSignal={0}
                />
              </div>
            </div>
          </div>
        </section>

        {/* Bottom Editorial Band: 2 Gradient Swatches + Bottom-Right 4-Tile Features Gallery */}
        <section
          aria-label="Features Gallery"
          className="relative z-20 shrink-0 pt-1 sm:pt-2 flex items-end justify-between gap-2 sm:gap-3"
        >
          {/* 2 Gradient Colour Choices */}
          <div className="shrink-0">
            <div className="text-[10px] tracking-wider uppercase text-[#161513]/70 font-medium mb-1.5">
              Colour
            </div>
            <div className="flex items-center gap-2">
              {PRODUCT_GRADIENTS.map((gradient) => {
                const isActive = gradient.id === selectedGradient;
                return (
                  <button
                    key={gradient.id}
                    type="button"
                    onClick={() => setSelectedGradient(gradient.id)}
                    title={gradient.name}
                    aria-label={`Select ${gradient.name} gradient`}
                    aria-pressed={isActive}
                    className={`h-8 px-2.5 border flex items-center gap-2 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                      isActive
                        ? 'border-[#161513] bg-[#F5F3EE] text-[#161513]'
                        : 'border-[#161513]/20 bg-transparent text-[#161513]/75 hover:border-[#161513]/55'
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 shrink-0 border border-black/15"
                      style={{
                        background: `linear-gradient(180deg, ${gradient.topColor} 0%, ${gradient.bottomColor} 100%)`,
                      }}
                      aria-hidden="true"
                    />
                    <span className="hidden sm:inline">{gradient.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Bottom-Right Features Gallery (4 Equal Tiles) */}
          <div className="w-[196px] sm:w-[296px] lg:w-[312px] shrink-0">
            <div className="flex items-center justify-between text-[10px] tracking-wider uppercase text-[#161513]/70 mb-1.5">
              <span className="font-medium text-[#161513]">Features</span>
              <span className="tabular-nums">( 01 — 04 )</span>
            </div>

            <div className="grid grid-cols-4 gap-1.5 sm:gap-2">
              {PRODUCT_FEATURES.map((feature, idx) => (
                <button
                  key={feature.id}
                  type="button"
                  onClick={() => openFeature(idx, false)}
                  title={feature.title}
                  aria-label={`Open feature ${feature.index}: ${feature.title}`}
                  className="group relative aspect-square w-full overflow-hidden bg-[#F5F3EE] border border-[#161513]/15 hover:border-[#161513] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#161513]"
                >
                  <img
                    src={feature.image}
                    alt={feature.title}
                    referrerPolicy="no-referrer"
                    className={`h-full w-full object-cover ${
                      feature.imageObjectClass || 'object-top'
                    } group-hover:scale-105 transition-transform duration-300`}
                  />
                </button>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Feature Detail & Buy/Waitlist Overlay */}
      <FeatureOverlay
        isOpen={overlayOpen}
        activeFeatureIndex={activeFeatureIndex}
        initialShowBuyForm={openDirectlyToBuy}
        selectedGradient={selectedGradient}
        onSelectGradient={setSelectedGradient}
        hasConnectedSheet={Boolean(user && connectedSheet)}
        onClose={() => setOverlayOpen(false)}
        onSelectFeature={(idx) => setActiveFeatureIndex(idx)}
        onSubmitWaitlist={handleSubmitWaitlist}
      />

      {/* Google Sheets Connection & Live Entries Modal */}
      <GoogleSheetModal
        isOpen={sheetModalOpen}
        user={user}
        isSigningIn={isSigningIn}
        authNotice={authNotice}
        connectedSheet={connectedSheet}
        sheetRows={sheetRows}
        isLoadingRows={isLoadingRows}
        sheetError={sheetError}
        queuedEntries={queuedEntries}
        onClose={() => setSheetModalOpen(false)}
        onSignIn={handleGoogleSignIn}
        onSignOut={handleGoogleSignOut}
        onCreateSheet={handleCreateDefaultSheet}
        onLinkSheetId={handleLinkSheetId}
        onRefreshRows={handleRefreshRows}
        onSyncQueuedEntries={handleSyncQueuedEntries}
      />
      <Analytics />
    </div>
  );
}
