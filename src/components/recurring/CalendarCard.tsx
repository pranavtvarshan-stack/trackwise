import React, { useState, useSyncExternalStore } from 'react';
import { CalendarCheck, Loader2 } from 'lucide-react';
import { useGoogleAuth } from '../../context/GoogleAuthContext';
import { CALENDAR_NAME, calendarSnapshot, onCalendarChange, readCalendar, REMIND_DAYS, updateCalendar } from '../../services/calendarSync';
import { FIELD_CLASS, LABEL_CLASS } from '../common/formStyles';
import { useConfirm } from '../common/useConfirm';

const daysLabel = (days: number) => (days === 7 ? '1 week before' : `${days} day${days === 1 ? '' : 's'} before`);

/** Keeps the bills in a Google calendar of their own, with reminders. Only for people who sign in. */
export const CalendarCard: React.FC<{ onSync: () => void }> = ({ onSync }) => {
  const { user, connectCalendar, turnOffCalendar } = useGoogleAuth();
  const userId = user?.id ?? '';
  useSyncExternalStore(onCalendarChange, () => calendarSnapshot(userId));
  const settings = readCalendar(userId);
  const [days, setDays] = useState(settings?.days ?? 1);
  const [isRemoving, setIsRemoving] = useState(false);
  const [removeError, setRemoveError] = useState('');
  const { ask, dialog } = useConfirm();
  if (!user) return null;

  const isOn = settings !== null && !settings.needsAccess;
  const error = removeError || settings?.error;

  const changeDays = (next: number) => {
    setDays(next);
    if (!isOn) return;
    updateCalendar(userId, { days: next });
    onSync();
  };

  const turnOff = async () => {
    setRemoveError('');
    setIsRemoving(true);
    try {
      await turnOffCalendar();
    } catch {
      setRemoveError('The calendar could not be removed. Check your connection and try again.');
    }
    setIsRemoving(false);
  };

  const status = !isOn
    ? `Adds your bills to a new calendar called "${CALENDAR_NAME}" and keeps it up to date. TrackWise cannot see your other calendars.`
    : settings.sent
      ? `On. Your bills are in "${CALENDAR_NAME}", and changes are sent at each sync.`
      : error ? 'On, but not up to date.' : 'On. Your bills are being added.';

  return (
    <section aria-labelledby="calendar-title" className="card p-5 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
      {dialog}
      <div className="min-w-0 flex gap-3 sm:self-center">
        <CalendarCheck size={20} aria-hidden="true" className="flex-shrink-0 mt-0.5 text-accent-text" />
        <div>
          <h3 id="calendar-title" className="text-base font-semibold text-fg">Google Calendar reminders</h3>
          <p className="text-xs text-fg-muted">{status}</p>
          {error && <p role="alert" className="mt-1 text-xs font-medium text-expense-text">{error}</p>}
        </div>
      </div>
      <div className="flex items-end gap-2 flex-shrink-0">
        <div className="flex-1">
          <label htmlFor="calendar-days" className={LABEL_CLASS}>Remind me at 9 am</label>
          <select id="calendar-days" value={days} onChange={(e) => changeDays(Number(e.target.value))} className={FIELD_CLASS}>
            {REMIND_DAYS.map((d) => <option key={d} value={d}>{daysLabel(d)}</option>)}
          </select>
        </div>
        {isOn ? (
          <button
            type="button"
            disabled={isRemoving}
            onClick={() =>
              ask({
                title: 'Turn off calendar reminders?',
                message: `This deletes the "${CALENDAR_NAME}" calendar from Google Calendar. Your bills stay in TrackWise, and your other calendars are not touched.`,
                confirmLabel: 'Turn off',
                onConfirm: turnOff,
              })
            }
            className="btn btn-secondary"
          >
            {isRemoving && <Loader2 size={15} className="animate-spin" aria-hidden="true" />}
            Turn off
          </button>
        ) : (
          <button type="button" onClick={() => connectCalendar(days)} className="btn btn-primary">
            {settings?.needsAccess ? 'Connect again' : 'Connect'}
          </button>
        )}
      </div>
    </section>
  );
};
