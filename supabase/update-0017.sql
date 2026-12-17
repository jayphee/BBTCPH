-- Safe to run more than once. Run this after update-0016. Tax exemption follows the day rate and the minimum wage in Settings.
-- Tax exemption now follows the day rate (minimum wage earners, set in Settings); the manual switch is retired.
-- Safe to run more than once.
update public.employees set tax_exempt = false where tax_exempt;
