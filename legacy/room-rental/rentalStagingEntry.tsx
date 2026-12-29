import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'react-hot-toast';

import '../../src/index.css';
import RoomRentalTab from './RoomRentalTab';
import { useRoomRental } from './useRoomRental';
import { createRentalStagingBridge } from './rentalStagingBridge';

const firebaseBridge = createRentalStagingBridge();

function RentalStagingPreview() {
  const rental = useRoomRental({ scriptUrl: '', adminToken: '', enabled: true, firebaseBridge });

  return (
    <div style={{ minHeight: '100dvh', background: '#f0f2f8' }}>
      <main style={{ width: '100%', maxWidth: 1440, margin: '0 auto', padding: 'clamp(14px, 2vw, 28px)', boxSizing: 'border-box' }}>
        <RoomRentalTab
          centerName="LỚP TOÁN NK"
          sub="rental"
          setSub={() => undefined}
          month={rental.month}
          setMonth={rental.setMonth}
          payments={rental.payments}
          slots={rental.slots}
          monthlyPeriods={rental.monthlyPeriods}
          pricePlans={rental.pricePlans}
          loading={rental.loading}
          loadError={rental.loadError}
          saving={rental.saving}
          readOnly={rental.readOnly}
          source={rental.source}
          onReload={rental.reload}
          onSaveMonthlyPayment={rental.saveMonthlyPayment}
          onSaveSlot={rental.saveSlot}
          onVoidPayment={rental.voidPayment}
        />
      </main>
    </div>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Toaster position="top-center" />
    <RentalStagingPreview />
  </StrictMode>,
);
