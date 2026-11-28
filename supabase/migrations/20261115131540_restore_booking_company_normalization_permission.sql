-- Company creation during booking confirmation evaluates the normalization index.
-- Allow the website backend to evaluate it while keeping browser roles out.
grant execute on function private.normalize_company_name(text) to service_role;
