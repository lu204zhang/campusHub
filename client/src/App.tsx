import { useState } from 'react';

import './App.css';
import { BookingForm } from './components/BookingForm';
import { LoginForm } from './components/LoginForm';
import { ResourceList } from './components/ResourceList';
import { UserReservations } from './components/UserReservations';
import type { Identity, Resource } from './api/campushubApi';

function App(): React.JSX.Element {
  // Kept in memory only (not localStorage), so the token is never persisted in the browser.
  const [identity, setIdentity] = useState<Identity | undefined>(undefined);
  const [bookingResource, setBookingResource] = useState<Resource | undefined>(undefined);
  const [bookingRefreshSignal, setBookingRefreshSignal] = useState<number>(0);

  function handleBooked(): void {
    setBookingResource(undefined);
    setBookingRefreshSignal((signal) => signal + 1);
  }

  function handleSignOut(): void {
    setBookingResource(undefined);
    setIdentity(undefined);
  }

  if (identity === undefined) {
    return (
      <div className="app">
        <h1>CampusHub</h1>
        <LoginForm onSignedIn={setIdentity} />
      </div>
    );
  }

  return (
    <div className="app">
      <h1>CampusHub</h1>

      <div className="sessionBar">
        <p className="sessionText">
          Signed in as <strong>{identity.userId}</strong> ({identity.role}) at{' '}
          <strong>{identity.tenantId}</strong>
        </p>
        <button type="button" className="signOutButton" onClick={handleSignOut}>
          Sign out
        </button>
      </div>

      <h2 className="sectionHeading">Resources</h2>
      <ResourceList identity={identity} onBook={setBookingResource} />

      {bookingResource !== undefined && (
        <>
          <h2 className="sectionHeading">New booking</h2>
          <BookingForm
            identity={identity}
            resource={bookingResource}
            onBooked={handleBooked}
            onCancel={() => setBookingResource(undefined)}
          />
        </>
      )}

      <h2 className="sectionHeading">My bookings</h2>
      <UserReservations identity={identity} refreshSignal={bookingRefreshSignal} />
    </div>
  );
}

export default App;
