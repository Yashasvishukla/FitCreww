import Link from 'next/link';
import type { getOwnerDashboard } from '@fitcrew/db';
import { Icon, Initials, type IconName } from '../../design';
import { Dropdown } from '../dropdown';
import { ResponsiveDetails } from '../responsive-details';
import { EarningsRange } from './earnings-range';
import { ActivityChart } from './activity-chart';

type Dashboard = Awaited<ReturnType<typeof getOwnerDashboard>>;
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const formatDay = (date: string) => new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const numberOf = (value: number, noun: string) => `${value} ${noun}${value === 1 ? '' : 's'}`;

export function OwnerDashboard({ tenantId, data }: { tenantId: string; data: Dashboard }) {
  const link = (path: string) => `${path}?tenantId=${encodeURIComponent(tenantId)}`;
  const { kpis, exceptions, period, activity, coaches, organizations } = data;
  const today = data.refreshedAt.slice(0, 10);
  const calendarDate = new Date(today);
  const date = calendarDate.toLocaleDateString('en-GB', { dateStyle: 'full', timeZone: 'UTC' });
  const shortDate = calendarDate.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  const tasks: { id: string; icon: IconName; label: string; count: number; tone: string }[] = [
    { id: 'evaluations', icon: 'clipboard', label: 'Evaluations due', count: exceptions.overdueEvaluations.length, tone: 'orange' },
    { id: 'subscriptions', icon: 'clock', label: 'Expired subscriptions', count: exceptions.lapsedSubscriptions.length, tone: 'rose' },
    { id: 'inactive', icon: 'people', label: 'Inactive clients', count: exceptions.inactiveClients.length, tone: 'blue' },
    { id: 'payouts', icon: 'wallet', label: 'Coach payouts', count: exceptions.unsettledPayables.length, tone: 'purple' },
  ];
  const pending = tasks.filter(task => task.count > 0);
  const range = [period.earningsFrom, period.earningsTo].map(day =>
    day.slice(0, 4) === today.slice(0, 4) ? formatDay(day) : formatDay(day) + ' ' + day.slice(0, 4)
  ).join(' – ');
  const review = link('/dashboard/exceptions');

  return <>
    <header className="page-title overview-title">
      <div><h1>Overview</h1><time dateTime={today}><span className="overview-date-full">{date}</span><span className="overview-date-short">{shortDate}</span></time></div>
      <div className="page-actions">
        <Link className="primary-button" href={link('/clients') + '&add=1'}>Add client</Link>
        <Link className="secondary-button" href={link('/training') + '&log=1'}>Log session</Link>
        <Dropdown buttonClassName="secondary-button" label="More actions" trigger={<>More <Icon name="down" size={15} /></>}>
          <Link href={link('/coaches') + '&add=1'}><Icon name="person" />Invite coach</Link>
          <Link href={link('/organizations') + '&add=1'}><Icon name="building" />Add organization</Link>
          <Link href={link('/money') + '#collection'}><Icon name="wallet" />Record payment</Link>
        </Dropdown>
      </div>
    </header>
    <div className="overview">
      <section className="stats" aria-label="Business metrics">
        <Metric label="Active clients" value={String(kpis.activeClients)} icon="people" tone="blue" href={link('/clients')} />
        <Metric label="Sessions this week" value={String(kpis.sessionsThisWeek)} icon="dumbbell" tone="purple" href={link('/training')} />
        <Metric label="Monthly revenue" value={inr.format(kpis.revenueThisMonth)} icon="revenue" tone="green" href={link('/money')} />
        <Metric label="Payouts due" value={inr.format(kpis.outstandingPayables)} icon="wallet" tone="orange" href={review + '#payouts'} />
      </section>

      <div className="overview-row overview-priorities">
        <section className="summary-panel task-panel" aria-label="Needs attention">
          <div className="panel-title"><h2>Needs attention</h2><Link href={review} aria-label="View all items that need attention">View all</Link></div>
          {pending.length ? pending.map(task => <Link className="task-row" key={task.id} href={review + '#' + task.id}>
            <span className={'symbol ' + task.tone}><Icon name={task.icon} /></span>
            {task.label}<strong>{task.count}</strong><Icon name="right" size={16} />
          </Link>) : <p className="task-clear"><span className="symbol green"><Icon name="check" /></span>You’re all caught up.</p>}
        </section>
        <ActivityChart days={activity.dailySessions} />
      </div>

      <ResponsiveDetails label="More overview details">
        <div className="overview-row">
          <section className="summary-panel">
            <div className="panel-title"><h2>Recent sessions</h2><Link href={link('/training')}>Training <Icon name="right" size={14} /></Link></div>
            {activity.recentSessions.length ? activity.recentSessions.map(session =>
              <Link className="summary-row" key={session.id} href={link('/training') + '&view=history&clientId=' + session.clientId}>
                <Initials name={session.clientName} /><strong>{session.clientName}</strong>
                <span>{session.sessionDate === today ? 'Today' : formatDay(session.sessionDate)} · {session.startTime}</span>
                <Icon name="right" size={16} />
              </Link>) : <p className="blank-message">No sessions in the last 30 days.</p>}
          </section>
          <section id="earnings" className="summary-panel commission">
            <div className="panel-title"><h2>Net earnings</h2></div>
            <p>Commission from confirmed payments</p>
            <div className="commission-values">
              <div>{range}<strong>{inr.format(kpis.ownerEarningsForRange)}</strong></div>
              <div>All time<strong>{inr.format(kpis.ownerEarningsOverall)}</strong></div>
            </div>
            <EarningsRange tenantId={tenantId} from={period.earningsFrom} to={period.earningsTo} />
          </section>
        </div>

        <div className="overview-row team-row">
          <section className="summary-panel">
            <div className="panel-title"><h2>Coaches</h2><Link href={link('/coaches')} aria-label="View all coaches">View all</Link></div>
            {coaches.length ? coaches.slice(0, 4).map(coach =>
              <div className="summary-row" key={coach.coachPartyId}>
                <Initials name={coach.name} /><strong>{coach.name}<small>{numberOf(coach.activeClients, 'client')} · {numberOf(coach.sessionsThisWeek, 'session')} this week</small></strong>
                <span>{coach.outstandingPayable ? inr.format(coach.outstandingPayable) + ' due' : 'Settled'}</span>
              </div>) : <p className="blank-message">No coaches yet. <Link href={link('/coaches') + '&add=1'}>Invite a coach</Link></p>}
          </section>
          <section className="summary-panel">
            <div className="panel-title"><h2>Organizations</h2><Link href={link('/organizations')} aria-label="View all organizations">View all</Link></div>
            {organizations.length ? organizations.slice(0, 4).map(org =>
              <div className="summary-row" key={org.organizationId}>
                <span className="symbol purple"><Icon name="building" /></span>
                <strong>{org.name}<small>{numberOf(org.members, 'member')} · {org.coaches} {org.coaches === 1 ? 'coach' : 'coaches'}</small></strong>
                <span>{org.agreementStatus}</span>
              </div>) : <p className="blank-message">No active organizations.</p>}
          </section>
        </div>
        <p className="dashboard-refresh">Updated {new Date(data.refreshedAt).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })} IST · <a href={link('/dashboard') + (period.earningsFrom === period.monthStarting && period.earningsTo === today ? '' : `&earningsFrom=${period.earningsFrom}&earningsTo=${period.earningsTo}`)}>Refresh</a></p>
      </ResponsiveDetails>
    </div>
  </>;
}

function Metric({ label, value, icon, tone, href }: { label: string; value: string; icon: IconName; tone: string; href: string }) {
  return <Link href={href} className="stat">
    <span className={'symbol ' + tone}><Icon name={icon} size={22} /></span>
    <span>{label}</span><strong>{value}</strong>
  </Link>;
}
