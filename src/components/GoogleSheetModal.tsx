import React, { useState } from 'react';
import {
  ExternalLink,
  FileSpreadsheet,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import {
  ConnectedSpreadsheet,
  WaitlistEntryInput,
  WaitlistSheetRow,
} from '../lib/googleSheets';
import { GoogleSignInButton } from './GoogleSignInButton';

interface GoogleSheetModalProps {
  isOpen: boolean;
  user: User | null;
  isSigningIn: boolean;
  authNotice: string | null;
  connectedSheet: ConnectedSpreadsheet | null;
  sheetRows: WaitlistSheetRow[];
  isLoadingRows: boolean;
  sheetError: string | null;
  queuedEntries: WaitlistEntryInput[];
  onClose: () => void;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onCreateSheet: () => Promise<ConnectedSpreadsheet | null>;
  onLinkSheetId: (urlOrId: string) => Promise<void>;
  onRefreshRows: () => Promise<void>;
  onSyncQueuedEntries: () => Promise<void>;
}

export const GoogleSheetModal: React.FC<GoogleSheetModalProps> = ({
  isOpen,
  user,
  isSigningIn,
  authNotice,
  connectedSheet,
  sheetRows,
  isLoadingRows,
  sheetError,
  queuedEntries,
  onClose,
  onSignIn,
  onSignOut,
  onCreateSheet,
  onLinkSheetId,
  onRefreshRows,
  onSyncQueuedEntries,
}) => {
  const [sheetInput, setSheetInput] = useState('');
  const [isBusy, setIsBusy] = useState(false);
  const [confirmSyncOpen, setConfirmSyncOpen] = useState(false);

  if (!isOpen) return null;

  const handleLinkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sheetInput.trim()) return;
    setIsBusy(true);
    try {
      await onLinkSheetId(sheetInput);
      setSheetInput('');
    } finally {
      setIsBusy(false);
    }
  };

  const handleCreateClick = async () => {
    setIsBusy(true);
    try {
      await onCreateSheet();
    } finally {
      setIsBusy(false);
    }
  };

  const handleConfirmSync = async () => {
    setIsBusy(true);
    try {
      await onSyncQueuedEntries();
      setConfirmSyncOpen(false);
    } finally {
      setIsBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#161513]/45 p-4 md:p-8"
      role="dialog"
      aria-modal="true"
      aria-labelledby="sheet-modal-title"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-3xl max-h-[90vh] overflow-y-auto bg-[#F5F3EE] text-[#161513] border border-[#161513]/15 shadow-2xl p-6 md:p-8"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Google Sheet settings"
          className="absolute top-4 right-4 flex h-10 w-10 items-center justify-center border border-[#161513]/15 bg-[#F5F3EE] text-[#161513] hover:bg-[#161513] hover:text-[#F5F3EE] transition-colors"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-center gap-2 text-xs text-[#161513]/60 mb-2">
          <FileSpreadsheet className="h-3.5 w-3.5" />
          <span>Google Sheets Integration</span>
        </div>

        <h2
          id="sheet-modal-title"
          className="font-serif text-3xl leading-tight text-[#161513] pr-10"
        >
          Waitlist Spreadsheet
        </h2>

        {!user ? (
          /* Signed-Out Connect Screen (No fake/seeded sheet data) */
          <div className="mt-6 p-6 border border-[#161513]/15 bg-[#EBE9E4]">
            <p className="text-sm leading-relaxed text-[#161513]/80 max-w-xl">
              Sign in with Google to create a new{' '}
              <span className="font-medium text-[#161513]">
                Bubbly Waitlist Submissions
              </span>{' '}
              Google Sheet or connect an existing spreadsheet. Once connected, every
              waitlist reservation—customer name, email, phone number, and perceived
              value—appends directly as a new row.
            </p>
            <div className="mt-5">
              <GoogleSignInButton onClick={onSignIn} disabled={isSigningIn} />
            </div>
            {authNotice && (
              <p className="mt-3 text-xs text-red-700" role="alert">
                {authNotice}
              </p>
            )}
            {queuedEntries.length > 0 && (
              <p className="mt-4 text-xs text-[#161513]/70">
                {queuedEntries.length} waitlist{' '}
                {queuedEntries.length === 1 ? 'entry is' : 'entries are'} queued in
                this session and ready to save once you sign in.
              </p>
            )}
          </div>
        ) : (
          /* Authenticated Google Sheets Workspace */
          <div className="mt-5 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#161513]/12 text-xs">
              <div className="text-[#161513]/75">
                Signed in as{' '}
                <span className="font-medium text-[#161513]">
                  {user.email || user.displayName}
                </span>
              </div>
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 text-[#161513]/70 hover:text-[#161513] transition-colors whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign out</span>
              </button>
            </div>

            {/* Spreadsheet Setup / Selector */}
            <div className="p-5 border border-[#161513]/15 bg-[#EBE9E4] space-y-4">
              {connectedSheet ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-xs text-[#161513]/60">
                      Connected Spreadsheet · Tab: {connectedSheet.sheetTitle}
                    </div>
                    <div className="text-base font-medium text-[#161513] mt-0.5">
                      {connectedSheet.title}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={onRefreshRows}
                      disabled={isLoadingRows}
                      className="h-9 px-3 border border-[#161513]/20 text-xs font-medium text-[#161513] hover:bg-[#161513]/5 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${isLoadingRows ? 'animate-spin' : ''}`}
                      />
                      <span>Refresh</span>
                    </button>
                    <a
                      href={connectedSheet.spreadsheetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="h-9 px-3 bg-[#161513] text-[#F5F3EE] text-xs font-medium hover:bg-[#2B2926] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <span>Open Sheet</span>
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-medium text-[#161513]">
                      No spreadsheet linked yet
                    </div>
                    <div className="text-xs text-[#161513]/70 mt-0.5">
                      Create a ready-to-use Bubbly Waitlist sheet or paste an existing
                      Google Sheet URL.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleCreateClick}
                    disabled={isBusy}
                    className="h-10 px-4 bg-[#161513] text-[#F5F3EE] text-xs font-medium hover:bg-[#2B2926] disabled:opacity-50 transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    {isBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    <span>Create &ldquo;Bubbly Waitlist&rdquo; Sheet</span>
                  </button>
                </div>
              )}

              <form onSubmit={handleLinkSubmit} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={sheetInput}
                  onChange={(e) => setSheetInput(e.target.value)}
                  placeholder="Paste Google Sheet URL or Spreadsheet ID..."
                  className="flex-1 h-9 px-3 bg-[#F5F3EE] border border-[#161513]/20 text-xs text-[#161513] placeholder:text-[#161513]/40 focus:border-[#161513] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isBusy || !sheetInput.trim()}
                  className="h-9 px-4 border border-[#161513]/25 bg-[#F5F3EE] text-xs font-medium text-[#161513] hover:bg-[#161513] hover:text-[#F5F3EE] disabled:opacity-45 transition-colors whitespace-nowrap"
                >
                  Connect Sheet
                </button>
              </form>
            </div>

            {/* Queued Session Entries Sync Banner (Explicit Confirmation Required) */}
            {queuedEntries.length > 0 && connectedSheet && (
              <div className="p-4 border border-[#161513]/20 bg-[#EFECE6]">
                {!confirmSyncOpen ? (
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-xs text-[#161513]">
                      {queuedEntries.length} waitlist{' '}
                      {queuedEntries.length === 1 ? 'submission' : 'submissions'} waiting
                      to be saved to{' '}
                      <span className="font-semibold">{connectedSheet.title}</span>.
                    </span>
                    <button
                      type="button"
                      onClick={() => setConfirmSyncOpen(true)}
                      className="h-9 px-4 bg-[#161513] text-[#F5F3EE] text-xs font-medium hover:bg-[#2B2926] transition-colors whitespace-nowrap"
                    >
                      Save Queued Entries to Sheet
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className="text-xs text-[#161513]">
                      Confirm appending {queuedEntries.length} waitlist{' '}
                      {queuedEntries.length === 1 ? 'row' : 'rows'} to{' '}
                      <span className="font-semibold">
                        {connectedSheet.title} ({connectedSheet.sheetTitle})
                      </span>
                      ?
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleConfirmSync}
                        disabled={isBusy}
                        className="h-9 px-4 bg-[#161513] text-[#F5F3EE] text-xs font-medium hover:bg-[#2B2926] disabled:opacity-50 transition-colors whitespace-nowrap"
                      >
                        {isBusy ? 'Saving...' : 'Confirm & Append'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmSyncOpen(false)}
                        className="h-9 px-4 border border-[#161513]/20 text-xs text-[#161513] hover:bg-[#161513]/5 transition-colors whitespace-nowrap"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {sheetError && (
              <div className="p-3 border border-red-300 bg-red-50 text-xs text-red-800 flex items-center justify-between gap-3">
                <span>{sheetError}</span>
                <button
                  type="button"
                  onClick={onSignIn}
                  className="underline font-medium whitespace-nowrap"
                >
                  Re-authenticate
                </button>
              </div>
            )}

            {/* Real Live Rows From Google Sheet */}
            {connectedSheet && (
              <div>
                <div className="flex items-center justify-between text-xs text-[#161513]/65 mb-2.5">
                  <span>Live Sheet Entries</span>
                  <span className="tabular-nums">{sheetRows.length} rows</span>
                </div>

                {isLoadingRows ? (
                  <div className="space-y-2 py-4">
                    <div className="h-8 w-full bg-[#EBE9E4] animate-pulse" />
                    <div className="h-8 w-full bg-[#EBE9E4] animate-pulse" />
                    <div className="h-8 w-full bg-[#EBE9E4] animate-pulse" />
                  </div>
                ) : sheetRows.length === 0 ? (
                  <div className="py-8 text-center border border-[#161513]/12 text-xs text-[#161513]/65">
                    No waitlist entries in this sheet yet. Submit the Buy form on any
                    feature overlay to add the first row.
                  </div>
                ) : (
                  <div className="overflow-x-auto border border-[#161513]/12">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-[#161513]/12 bg-[#EBE9E4] text-[#161513]/70">
                          <th className="py-2.5 px-3 font-medium">Name</th>
                          <th className="py-2.5 px-3 font-medium">Email</th>
                          <th className="py-2.5 px-3 font-medium">Phone</th>
                          <th className="py-2.5 px-3 font-medium">Worth</th>
                          <th className="py-2.5 px-3 font-medium">Finish</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sheetRows.map((row, i) => (
                          <tr
                            key={`${row.email}-${row.submittedAt}-${i}`}
                            className="border-b border-[#161513]/10 last:border-b-0"
                          >
                            <td className="py-2.5 px-3 font-medium text-[#161513]">
                              {row.name}
                            </td>
                            <td className="py-2.5 px-3 text-[#161513]/80">
                              {row.email}
                            </td>
                            <td className="py-2.5 px-3 text-[#161513]/80 tabular-nums">
                              {row.phone}
                            </td>
                            <td className="py-2.5 px-3 font-medium text-[#161513] tabular-nums">
                              {row.worthAmount}
                            </td>
                            <td className="py-2.5 px-3 text-[#161513]/75">
                              {row.preferredFinish}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
