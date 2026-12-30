"use client";

import { useSetupReturn } from "@/components/shop-setup/useSetupReturn";
import { SupplierPayoutSettings } from "@/components/settings/SupplierPayoutSettings";

export default function SupplierPayoutAccountPage() {
  const returnToSetup = useSetupReturn("payoutQr");
  return (
    <SupplierPayoutSettings
      onSaved={(account) => {
        if (account.qr) returnToSetup();
      }}
    />
  );
}
