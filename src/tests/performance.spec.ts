import { availableParallelism } from 'node:os';
import { test, expect, type CDPSession } from '@playwright/test';
import { expectInk, openFixture, scrollToLastPage } from './viewer-performance';

// Measure the viewer's renderer process as a share of host CPU capacity, excluding unrelated host workloads.
async function cpuTotals(session: CDPSession) {
  const { metrics } = await session.send('Performance.getMetrics');
  const { Timestamp, ProcessTime } = Object.fromEntries(metrics.map(m => [m.name, m.value]));
  return { elapsed: Timestamp, busy: ProcessTime };
}

type CpuSample = Awaited<ReturnType<typeof cpuTotals>>;

function cpuUsage(start: CpuSample, end: CpuSample) {
  expect(end.elapsed).toBeGreaterThan(start.elapsed);
  expect(end.busy).toBeGreaterThan(start.busy);
  return 100 * (end.busy - start.busy) / (end.elapsed - start.elapsed) / availableParallelism();
}

for (const profile of [
  { name: 'Desktop HiDPI', width: 1280, height: 800, deviceScaleFactor: 2, mobile: false,
    renderMs: 5000, scrollMs: 5000, cpu: 80, scrollCpu: 85 },
  { name: 'Mobile HiDPI with throttled CPU', width: 375, height: 667, deviceScaleFactor: 3, mobile: true,
    renderMs: 10000, scrollMs: 6000, cpu: 90, scrollCpu: 95 }
]) {
  test(profile.name + ' paints the requested spread and scrolls to the last page', async ({ page }) => {
    const { width, height, deviceScaleFactor, mobile } = profile;
    await page.setViewportSize({ width, height });
    const session = await page.context().newCDPSession(page);
    await session.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor, mobile });
    if (mobile) await session.send('Emulation.setCPUThrottlingRate', { rate: 4 });

    await session.send('Performance.enable');
    const start = await cpuTotals(session);
    const metrics = await openFixture(page, '/double-spread.html', 3);
    const beforeScroll = await cpuTotals(session);
    const scrollMs = await scrollToLastPage(page, 54);
    await expectInk(page, 54);
    const end = await cpuTotals(session);
    const cpu = cpuUsage(start, end);
    const scrollCpu = cpuUsage(beforeScroll, end);
    console.log(profile.name, { ...metrics, scrollMs, cpu, scrollCpu });

    expect(metrics.initialRenderTime).toBeGreaterThanOrEqual(0);
    expect(metrics.initialRenderTime).toBeLessThan(profile.renderMs);
    expect(metrics.requestedPagePaintMs).toBeLessThan(profile.renderMs);
    expect(scrollMs).toBeLessThan(profile.scrollMs);
    expect(scrollCpu).toBeLessThan(profile.scrollCpu);
    expect(cpu).toBeLessThan(profile.cpu);
  });
}
