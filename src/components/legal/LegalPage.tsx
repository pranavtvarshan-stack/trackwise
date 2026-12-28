import React, { useEffect } from 'react';
import { ArrowLeft } from 'lucide-react';
import { APP_NAME, GOOGLE_DATA_POLICY_URL, GOOGLE_PERMISSIONS_URL, LEGAL_EFFECTIVE_DATE, SUPPORT_EMAIL } from '../../config/appConfig';
import { LegalLinks } from './LegalLinks';

export type LegalPageId = 'privacy' | 'terms';

export const LEGAL_PATHS: Partial<Record<string, LegalPageId>> = {
  '/privacy': 'privacy',
  '/terms': 'terms',
};

const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section className="space-y-2.5">
    <h2 className="text-lg font-semibold text-fg">{title}</h2>
    {children}
  </section>
);

const List: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <ul className="list-disc pl-5 space-y-1.5">{children}</ul>
);

const LINK = 'font-semibold text-accent-text underline';

const SupportEmail: React.FC = () => (
  <a href={`mailto:${SUPPORT_EMAIL}`} className={LINK}>
    {SUPPORT_EMAIL}
  </a>
);

const Privacy: React.FC = () => (
  <>
    <p>
      {APP_NAME} is a personal expense tracker. Your financial records stay on your device and, if you choose to sign
      in with Google, in a spreadsheet in your own Google Drive. If you also connect Google Calendar, your bills are
      copied to a calendar there.{' '}
      <strong>We have no central TrackWise database and cannot see your records.</strong>
    </p>

    <Section title="What is stored, and where">
      <List>
        <li>
          <strong>On your device (IndexedDB):</strong> transactions, accounts, categories, category rules, payment methods,
          budgets, goals, recurring items and receipt photos. This includes any names you enter for people who owe you
          money or lent you money. It works without signing in.
        </li>
        <li>
          <strong>On your device (localStorage):</strong> preferences and, when you are signed in, your Google name,
          email address, profile picture link, a short-lived access token, and the IDs of your spreadsheet and of your
          TrackWise calendar.
        </li>
        <li>
          <strong>For the app lock, only if you turn it on:</strong> a scrambled (hashed) form of your PIN, and an ID for
          your fingerprint unlock. They stay on that device. Your device checks the fingerprint itself, and TrackWise
          never receives it.
        </li>
        <li>
          <strong>In your Google Drive, only if you sign in:</strong> a spreadsheet holding the same records, plus image
          files for receipt photos that are too large for a spreadsheet cell.
        </li>
        <li>
          <strong>In your Google Calendar, only if you connect it:</strong> a calendar called TrackWise Bills with the
          name, amount, account and due dates of your bills, including transfers. If you share that calendar, the people
          you share it with can see them.
        </li>
      </List>
      <p>
        Statement files (CSV) that you import, and bank messages that you paste into Quick entry, are read in your
        browser. The file or message itself is not uploaded. The entries you save from it are records like any other.
      </p>
    </Section>

    <Section title="Google permissions we ask for">
      <List>
        <li>
          <strong>
            <code>drive.file</code>
          </strong>{' '}
          (<code className="break-all">https://www.googleapis.com/auth/drive.file</code>): lets TrackWise create, read
          and update only the files it created itself or that you opened with it. It cannot list or open anything else
          in your Drive.
        </li>
        <li>
          <strong>
            <code>calendar.app.created</code>
          </strong>{' '}
          (<code className="break-all">https://www.googleapis.com/auth/calendar.app.created</code>): asked for only if you
          connect Google Calendar on the Bills page. It lets TrackWise create its own calendar and manage the events in
          it. It cannot see your other calendars.
        </li>
        <li>
          <strong>
            <code>openid</code>, <code>email</code> and <code>profile</code>
          </strong>
          : used to show who is signed in and to keep each person's data separate on a shared device.
        </li>
      </List>
      <p>
        We use Google user data only to provide the backup and sync that you see in the app. We do not sell it, use it
        for advertising, share it with others or use it to train AI models.
      </p>
      <p>
        {APP_NAME}'s use and transfer of information received from Google APIs adheres to the{' '}
        <a href={GOOGLE_DATA_POLICY_URL} target="_blank" rel="noreferrer" className={LINK}>
          Google API Services User Data Policy
        </a>
        , including the Limited Use requirements.
      </p>
    </Section>

    <Section title="How sign-in works">
      <p>
        Sign-in takes place on Google's own page. Small server functions on our web host exchange and renew Google
        sign-in tokens. The tokens pass through these functions but are not saved there: the long-lived token is kept in
        a secure, HttpOnly cookie in your browser. If you add several Google accounts, each has its own cookie, and
        their names, email addresses and pictures are kept in this browser so that you can switch. Your
        financial records are never sent to these functions; your browser sends them directly to Google.
      </p>
    </Section>

    <Section title="Other services">
      <List>
        <li>Our web host processes standard request information, such as IP addresses, to deliver the app.</li>
        <li>Fonts are loaded from Google Fonts, so Google receives your IP address when the app loads.</li>
        <li>TrackWise has no advertising or analytics trackers.</li>
      </List>
    </Section>

    <Section title="Removing access and deleting your data">
      <List>
        <li>
          <strong>One step:</strong> open Settings and choose <strong>Disconnect Google &amp; Clear Local Data</strong>.
          This removes TrackWise's access to your Google account and erases all TrackWise data in that browser. Signing
          out alone does not erase your records from the device.
        </li>
        <li>
          <strong>Your TrackWise Bills calendar:</strong> choose <strong>Turn off</strong> under Google Calendar
          reminders on the Bills page to delete it. Do this before you disconnect or sign out. Otherwise the calendar
          stays, and you can delete it in Google Calendar.
        </li>
        <li>
          <strong>From Google:</strong> you can remove access at any time in your{' '}
          <a href={GOOGLE_PERMISSIONS_URL} target="_blank" rel="noreferrer" className={LINK}>
            Google Account permissions
          </a>
          .
        </li>
        <li>
          <strong>Your spreadsheet and receipt files</strong> belong to you and stay in your Drive until you delete them
          there.
        </li>
      </List>
      <p>Repeat the one-step option on each device and browser where you have used TrackWise.</p>
    </Section>

    <Section title="Security">
      <p>
        Anyone who can use your unlocked device and browser profile may be able to open your records, so protect your
        device with a screen lock. On a shared computer, use{' '}
        <strong>Disconnect Google &amp; Clear Local Data</strong> when you finish.
      </p>
      <p>
        The optional app lock keeps other people from opening TrackWise, but it does not encrypt the records stored on
        the device.
      </p>
    </Section>

    <Section title="Questions and grievances">
      <p>
        For privacy questions, requests or complaints, write to <SupportEmail />.
      </p>
    </Section>

    <Section title="Changes">
      <p>If this policy changes, we will update this page and the date at the top.</p>
    </Section>
  </>
);

const Terms: React.FC = () => (
  <>
    <p>By using {APP_NAME}, you agree to these terms. If you do not agree, please do not use it.</p>

    <Section title="What TrackWise is">
      <p>
        TrackWise is a <strong>personal expense tracking tool only</strong>. You enter or import your own records, and
        it organises and totals them.
      </p>
    </Section>

    <Section title="What TrackWise is not">
      <List>
        <li>It does not offer, arrange or recommend loans, credit lines or any other credit.</li>
        <li>It does not connect to your bank, scrape bank accounts, or ask for banking passwords, PINs or OTPs.</li>
        <li>It does not hold, move or receive money. A transfer in TrackWise is only a note of one you made yourself.</li>
        <li>
          It does not give financial, investment, tax or legal advice. Totals, budgets, reports and warnings about
          upcoming bills are estimates from what you entered, and are for information only.
        </li>
        <li>It is not a bank, a lender or a payment service.</li>
      </List>
    </Section>

    <Section title="Your responsibilities">
      <List>
        <li>Check that your entries and imported statements are correct. Your bank's records are the official ones.</li>
        <li>Only add information you have the right to use.</li>
        <li>
          Keep your own backups. Data kept only on your device can be lost if browser storage is cleared or the device
          is lost or damaged.
        </li>
        <li>
          Pay your bills on time. Reminders can be late, wrong or missing, so do not rely on them alone. Marking a bill as
          paid, skipping it or pausing it in TrackWise does not pay it or stop an automatic payment.
        </li>
        <li>
          Remember your app lock PIN. We cannot recover it. If you forget it, you have to erase the TrackWise data on that
          device to get back in.
        </li>
        <li>Keep your device and Google account secure.</li>
      </List>
    </Section>

    <Section title="Google services">
      <p>
        Google Sheets sync and Google Calendar reminders are optional and use your own Google account, so Google's terms
        also apply. They may stop if you remove access, change the structure of the spreadsheet, delete the calendar, or
        if Google's services are unavailable.
      </p>
      <p>
        TrackWise manages the TrackWise Bills calendar for you. Changes you make to its bill events there may be
        overwritten, and do not change your bills in TrackWise.
      </p>
    </Section>

    <Section title="Availability and liability">
      <p>
        TrackWise is provided "as is", without guarantees that it will always be available or free of errors. To the
        extent the law allows, we are not liable for losses that result from using it, including lost data or decisions
        based on its figures. Nothing here limits rights that cannot be limited by law.
      </p>
    </Section>

    <Section title="Stopping use">
      <p>
        You can stop at any time. Choose <strong>Disconnect Google &amp; Clear Local Data</strong> in Settings to remove
        access and erase TrackWise data in that browser. Our{' '}
        <a href="/privacy" className={LINK}>
          Privacy Policy
        </a>{' '}
        explains what is stored.
      </p>
    </Section>

    <Section title="Changes and contact">
      <p>
        If these terms change, we will update this page and the date at the top. For questions or complaints, write to{' '}
        <SupportEmail />.
      </p>
    </Section>
  </>
);

export const LegalPage: React.FC<{ page: LegalPageId }> = ({ page }) => {
  const title = page === 'privacy' ? 'Privacy Policy' : 'Terms of Service';
  useEffect(() => {
    document.title = `${title} | ${APP_NAME}`;
  }, [title]);

  return (
    <div className="min-h-screen bg-canvas text-fg-muted pt-safe">
      <main className="max-w-2xl mx-auto px-5 py-8 sm:py-12">
        <a
          href="/"
          className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-semibold text-accent-text hover:underline"
        >
          <ArrowLeft size={14} />
          Back to {APP_NAME}
        </a>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight text-fg">{title}</h1>
        <p className="mt-2 text-sm text-fg-subtle">Effective {LEGAL_EFFECTIVE_DATE}</p>
        <div className="card mt-6 p-5 sm:p-8 space-y-8 text-base leading-7">{page === 'privacy' ? <Privacy /> : <Terms />}</div>
        <LegalLinks className="mt-10 pt-5 border-t border-line text-fg-subtle" />
      </main>
    </div>
  );
};
