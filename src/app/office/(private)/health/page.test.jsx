// @vitest-environment node
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { createSupabaseAdminMock } from "@/test/supabase-admin-mock";
import HealthPage from "./page";
const getOfficeDb = vi.fn();
vi.mock("@/lib/server/office-auth", () => ({ getOfficeDb: () => getOfficeDb() }));
vi.mock("../../office-ui", () => ({ Card: ({ title, children }) => <section><h3>{title}</h3>{children}</section>, formatDate: value => value }));

it("shows a failed health-data load instead of a waiting status and zero checks", async () => {
  getOfficeDb.mockResolvedValue({ db: createSupabaseAdminMock({ tables: { conversion_health_runs: { data: null, error: { message: "Private database detail" } } } }) });
  const html = renderToStaticMarkup(await HealthPage());
  expect(html).toContain('role="alert"');
  expect(html).toContain("Health data unavailable");
  expect(html).not.toContain("first scheduled audit has not run");
  expect(html).not.toContain("Checks passed");
  expect(html).not.toContain("Private database detail");
});

it("keeps a genuine empty health history separate from a failed load", async () => {
  getOfficeDb.mockResolvedValue({ db: createSupabaseAdminMock({ tables: { conversion_health_runs: { data: [], error: null } } }) });
  const html = renderToStaticMarkup(await HealthPage());
  expect(html).toContain("first scheduled audit has not run");
  expect(html).not.toContain("Health data unavailable");
});

it("supports the real Supabase thenable builder without requiring a catch method", async () => {
  const builder = { select() { return this; }, order() { return this; }, limit() { return this; }, then(resolve, reject) { return Promise.resolve({ data: [], error: null }).then(resolve, reject); } };
  getOfficeDb.mockResolvedValue({ db: { from: () => builder } });
  const html = renderToStaticMarkup(await HealthPage());
  expect(html).toContain("first scheduled audit has not run");
});
