import EmergencyMap from '../components/EmergencyMap';
import { useState, useEffect } from 'react';
import LegalBanner from '../components/LegalBanner';
import WeatherCard from '../components/WeatherCard';
import IncidentReport from '../components/IncidentReport';
import Helplines from '../components/Helplines';
import Settings from '../components/Settings';
import Approvals from '../components/Approvals';
import logo from '../assets/logo.jpeg';
import { updateLocation, fetchFlaggedHazards } from '../lib/api';
import FlaggedReports from '../components/FlaggedReports';
import ShelterManager from '../components/ShelterManager';

const APPROVER_ROLES = ['ward_member', 'official', 'admin'];
const SHELTER_ROLES = ['volunteer', 'ward_member', 'official', 'admin'];

function Dashboard({ user, onLogout, onUserUpdate }) {
  const [activeTab, setActiveTab] = useState('weather');
  const canApprove = APPROVER_ROLES.includes(user?.role);
  const isAdmin = user?.role === 'admin';
  const [flaggedCount, setFlaggedCount] = useState(0);

  // Admin notification: number of flagged reports waiting for review (checked now and every minute)
  useEffect(() => {
    if (!isAdmin) return undefined;
    let cancelled = false;
    const check = async () => {
      try {
        const list = await fetchFlaggedHazards();
        if (!cancelled) setFlaggedCount(list.length);
      } catch {
        // ignore — the badge just won't update this time
      }
    };
    check();
    const timer = setInterval(check, 60000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [isAdmin]);

  // Automatically sends live GPS coordinates to backend when user enters Dashboard
  useEffect(() => {
    if ("geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition(
        async (position) => {
          try {
            await updateLocation({
              lat: position.coords.latitude,
              lng: position.coords.longitude
            });
          } catch (err) {
            console.error("Location log failed", err);
          }
        },
        (err) => console.error("GPS Error:", err),
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 } // Forces GPS hardware & avoids stale cached locations
      );
    }
  }, [user]);

  const displayName = user?.name || user?.fullName || user?.email;
  const roleLabel = (user?.role || 'citizen').replace('_', ' ');
  const pendingSuffix = user?.roleStatus === 'pending' ? ` · pending: ${(user?.requestedRole || '').replace('_', ' ')}` : '';

  const tabClass = (tab) => (activeTab === tab ? 'tab active' : 'tab');

  return (
    <div className="app-theme dashboard">
      {/* Top Header Bar */}
      <header className="glass topbar">
        <div className="brand">
          <img src={logo} alt="Logo" />
          <div>
            <h2 className="brand-name chrome-dark">NattilAlert</h2>
            <small>
              Logged in as: {displayName} ({roleLabel}{pendingSuffix})
            </small>
          </div>
        </div>

        <nav className="tabs">
          <button className={tabClass('weather')} onClick={() => setActiveTab('weather')}>
            Live Weather
          </button>
          <button className={tabClass('report')} onClick={() => setActiveTab('report')}>
            Report Hazard
          </button>
          <button className={tabClass('helpline')} onClick={() => setActiveTab('helpline')}>
            Helplines
          </button>
          {canApprove && (
            <button className={tabClass('approvals')} onClick={() => setActiveTab('approvals')}>
              Approvals
            </button>
          )}
          {isAdmin && (
            <button className={tabClass('flagged')} onClick={() => setActiveTab('flagged')}>
              Flagged Reports
              {flaggedCount > 0 && (
                <span
                  style={{
                    marginLeft: 6, background: '#e5384c', color: '#fff', borderRadius: 999,
                    padding: '1px 8px', fontSize: '0.72rem', fontWeight: 800
                  }}
                >
                  {flaggedCount}
                </span>
              )}
            </button>
          )}
          {SHELTER_ROLES.includes(user?.role) && (
            <button className={tabClass('shelters')} onClick={() => setActiveTab('shelters')}>
              Shelters
            </button>
          )}
          <button className={tabClass('settings')} onClick={() => setActiveTab('settings')}>
            Settings
          </button>
          <button className="btn btn-alert logout" onClick={onLogout}>
            Logout
          </button>
        </nav>
      </header>

      {/* Warning Notice */}
      <LegalBanner />

      {/* Main Content Area */}
      <main className="main">
        {/* Admin notification strip */}
        {isAdmin && flaggedCount > 0 && activeTab !== 'flagged' && (
          <div
            className="note note-error"
            style={{ cursor: 'pointer', marginBottom: '1rem' }}
            onClick={() => setActiveTab('flagged')}
          >
            ⚠ {flaggedCount} report{flaggedCount > 1 ? 's were' : ' was'} flagged by users and need{flaggedCount > 1 ? '' : 's'} your review. Click to open.
          </div>
        )}
        {activeTab === 'weather' && <WeatherCard />}
        {activeTab === 'report' && <IncidentReport user={user} />}
        {activeTab === 'helpline' && <Helplines user={user} />}
        {activeTab === 'approvals' && canApprove && <Approvals />}
        {activeTab === 'flagged' && isAdmin && <FlaggedReports onCountChange={setFlaggedCount} />}
        {activeTab === 'shelters' && SHELTER_ROLES.includes(user?.role) && <ShelterManager />}
        {activeTab === 'settings' && <Settings user={user} onUserUpdate={onUserUpdate} />}
        {(activeTab === 'weather' || activeTab === 'shelters') && <EmergencyMap />}
      </main>
    </div>
  );
}

export default Dashboard;