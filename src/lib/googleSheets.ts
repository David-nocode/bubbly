import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

export const SHEETS_SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
SHEETS_SCOPES.forEach((scope) => provider.addScope(scope));

let isSigningIn = false;
// OAuth access tokens are strictly kept in memory — never localStorage/sessionStorage.
let cachedAccessToken: string | null = null;

export interface WaitlistEntryInput {
  name: string;
  email: string;
  phone: string;
  worthAmount: string;
  preferredFinish: string;
  exploredFeature: string;
}

export interface WaitlistSheetRow {
  submittedAt: string;
  name: string;
  email: string;
  phone: string;
  worthAmount: string;
  preferredFinish: string;
  exploredFeature: string;
}

export interface ConnectedSpreadsheet {
  spreadsheetId: string;
  title: string;
  sheetTitle: string;
  spreadsheetUrl: string;
}

export const initGoogleAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthSignedOut?: () => void,
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user && cachedAccessToken) {
      onAuthSuccess?.(user, cachedAccessToken);
    } else if (!isSigningIn) {
      cachedAccessToken = null;
      onAuthSignedOut?.();
    }
  });
};

export const signInWithGoogleForSheets = async (): Promise<{
  user: User;
  accessToken: string;
}> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google Sheets permission was not granted.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getCachedAccessToken = (): string | null => cachedAccessToken;

export const signOutGoogle = async () => {
  await auth.signOut();
  cachedAccessToken = null;
};

export function extractSpreadsheetId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch && urlMatch[1]) {
    return urlMatch[1];
  }
  if (/^[a-zA-Z0-9-_]{15,}$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

const WAITLIST_HEADERS = [
  'Submitted At',
  'Customer Name',
  'Email Address',
  'Phone Number',
  'Perceived Value (GHS)',
  'Preferred Finish',
  'Explored Feature',
];

export async function createWaitlistSpreadsheet(
  accessToken: string,
): Promise<ConnectedSpreadsheet> {
  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: {
        title: 'Bubbly Waitlist Submissions',
      },
      sheets: [
        {
          properties: {
            title: 'Waitlist',
            gridProperties: {
              frozenRowCount: 1,
            },
          },
        },
      ],
    }),
  });

  if (!createRes.ok) {
    const errData = await createRes.json().catch(() => ({}));
    throw new Error(
      errData?.error?.message || `Failed to create spreadsheet (${createRes.status})`,
    );
  }

  const created = await createRes.json();
  const spreadsheetId: string = created.spreadsheetId;
  const sheetTitle: string = created.sheets?.[0]?.properties?.title || 'Waitlist';
  const sheetId: number = created.sheets?.[0]?.properties?.sheetId ?? 0;

  // Populate header row
  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/${encodeURIComponent(
      `${sheetTitle}!A1:G1`,
    )}?valueInputOption=USER_ENTERED`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        values: [WAITLIST_HEADERS],
      }),
    },
  );

  // Format header row cleanly
  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}:batchUpdate`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        requests: [
          {
            repeatCell: {
              range: {
                sheetId,
                startRowIndex: 0,
                endRowIndex: 1,
              },
              cell: {
                userEnteredFormat: {
                  backgroundColor: { red: 0.086, green: 0.082, blue: 0.075 },
                  textFormat: {
                    foregroundColor: { red: 0.96, green: 0.95, blue: 0.93 },
                    bold: true,
                  },
                },
              },
              fields: 'userEnteredFormat(backgroundColor,textFormat)',
            },
          },
        ],
      }),
    },
  ).catch(() => undefined);

  return {
    spreadsheetId,
    title: created.properties?.title || 'Bubbly Waitlist Submissions',
    sheetTitle,
    spreadsheetUrl:
      created.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${spreadsheetId}/edit`,
  };
}

export async function inspectSpreadsheet(
  accessToken: string,
  spreadsheetId: string,
): Promise<ConnectedSpreadsheet> {
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheetId,
    )}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties(sheetId,title)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(
      errData?.error?.message || `Unable to open spreadsheet (${res.status})`,
    );
  }

  const data = await res.json();
  const firstSheetTitle = data.sheets?.[0]?.properties?.title;
  if (!firstSheetTitle) {
    throw new Error('No worksheet tabs found in that Google Sheet.');
  }

  return {
    spreadsheetId: data.spreadsheetId,
    title: data.properties?.title || 'Connected Sheet',
    sheetTitle: firstSheetTitle,
    spreadsheetUrl:
      data.spreadsheetUrl ||
      `https://docs.google.com/spreadsheets/d/${data.spreadsheetId}/edit`,
  };
}

export async function appendWaitlistEntries(
  accessToken: string,
  spreadsheet: ConnectedSpreadsheet,
  entries: WaitlistEntryInput[],
): Promise<void> {
  const timestamp = new Date().toISOString();
  const values = entries.map((entry) => [
    timestamp,
    entry.name.trim(),
    entry.email.trim(),
    entry.phone.trim(),
    entry.worthAmount.trim(),
    entry.preferredFinish,
    entry.exploredFeature,
  ]);

  const range = `${spreadsheet.sheetTitle}!A:G`;
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheet.spreadsheetId,
    )}/values/${encodeURIComponent(
      range,
    )}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ values }),
    },
  );

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    const error = new Error(
      errData?.error?.message || `Failed to append row (${res.status})`,
    ) as Error & { status?: number };
    error.status = res.status;
    throw error;
  }
}

export async function fetchWaitlistRows(
  accessToken: string,
  spreadsheet: ConnectedSpreadsheet,
): Promise<WaitlistSheetRow[]> {
  const range = `${spreadsheet.sheetTitle}!A1:G200`;
  const res = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
      spreadsheet.spreadsheetId,
    )}/values/${encodeURIComponent(range)}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    const error = new Error(
      errData?.error?.message || `Failed to read spreadsheet (${res.status})`,
    ) as Error & { status?: number };
    error.status = res.status;
    throw error;
  }

  const data = await res.json();
  const rawRows: string[][] = Array.isArray(data.values) ? data.values : [];
  if (rawRows.length === 0) return [];

  // Skip header row if first row matches our header or standard header keywords
  const firstCell = (rawRows[0]?.[0] || '').toLowerCase();
  const dataRows =
    firstCell.includes('submitted') || firstCell.includes('timestamp') || firstCell.includes('date')
      ? rawRows.slice(1)
      : rawRows;

  return dataRows
    .filter((row) => row.some((cell) => String(cell || '').trim().length > 0))
    .map((row) => ({
      submittedAt: row[0] || '',
      name: row[1] || '',
      email: row[2] || '',
      phone: row[3] || '',
      worthAmount: row[4] || '',
      preferredFinish: row[5] || '',
      exploredFeature: row[6] || '',
    }))
    .reverse();
}
