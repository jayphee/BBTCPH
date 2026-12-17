-- Tax exemption now follows the day rate (minimum wage earners, set in Settings); the manual switch is retired.
-- Safe to run more than once.
update public.employees set tax_exempt = false where tax_exempt;
