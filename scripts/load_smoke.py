"""Load-smoke test: simulates a classroom of 30 students + teacher polling.

Usage:
    python scripts/load_smoke.py [--base-url http://localhost] [--duration 60]

Asserts p95 < 200ms and 0 errors over the test duration.
"""
import argparse
import asyncio
import statistics
import time
from dataclasses import dataclass, field

import httpx


@dataclass
class Metrics:
    latencies: list[float] = field(default_factory=list)
    errors: int = 0
    requests: int = 0


async def poll_run(client: httpx.AsyncClient, run_id: int, metrics: Metrics, stop: asyncio.Event):
    while not stop.is_set():
        t0 = time.perf_counter()
        try:
            r = await client.get(f"/api/lesson-runs/{run_id}", timeout=5)
            r.raise_for_status()
            metrics.latencies.append((time.perf_counter() - t0) * 1000)
            metrics.requests += 1
        except Exception:
            metrics.errors += 1
        await asyncio.sleep(2.5)


async def poll_board(client: httpx.AsyncClient, run_id: int, metrics: Metrics, stop: asyncio.Event):
    while not stop.is_set():
        t0 = time.perf_counter()
        try:
            r = await client.get(f"/api/lesson-runs/{run_id}/board", timeout=5)
            r.raise_for_status()
            metrics.latencies.append((time.perf_counter() - t0) * 1000)
            metrics.requests += 1
        except Exception:
            metrics.errors += 1
        await asyncio.sleep(1.0)


async def teacher_stroke(client: httpx.AsyncClient, run_id: int, token: str, metrics: Metrics, stop: asyncio.Event):
    while not stop.is_set():
        await asyncio.sleep(5)
        if stop.is_set():
            break
        t0 = time.perf_counter()
        try:
            r = await client.post(
                f"/api/lesson-runs/{run_id}/board/stroke",
                json={"points": [[10, 20], [30, 40]], "color": "#ff0000", "width": 3},
                headers={"Authorization": f"Bearer {token}"},
                timeout=5,
            )
            r.raise_for_status()
            metrics.latencies.append((time.perf_counter() - t0) * 1000)
            metrics.requests += 1
        except Exception:
            metrics.errors += 1


async def main():
    parser = argparse.ArgumentParser(description="TeachEye load-smoke test")
    parser.add_argument("--base-url", default="http://localhost", help="Base URL of the TeachEye stack")
    parser.add_argument("--duration", type=int, default=60, help="Test duration in seconds")
    parser.add_argument("--students", type=int, default=30, help="Number of simulated students")
    args = parser.parse_args()

    base = args.base_url.rstrip("/")
    metrics = Metrics()

    async with httpx.AsyncClient(base_url=base) as client:
        r = await client.post("/api/auth/login", json={"name": "admin", "password": "admin"})
        if r.status_code != 200:
            print(f"Login failed: {r.status_code} {r.text}")
            return
        token = r.json()["token"]
        headers = {"Authorization": f"Bearer {token}"}

        r = await client.get("/api/lessons", headers=headers)
        lessons = r.json()
        if not lessons:
            print("No lessons found. Create at least one lesson first.")
            return
        lesson_id = lessons[0]["id"]

        r = await client.post(
            "/api/lesson-runs",
            json={"lesson_id": lesson_id, "class_name": "LOAD"},
            headers=headers,
        )
        run_id = r.json()["run"]["id"]

        stop = asyncio.Event()
        tasks = []

        for i in range(args.students):
            if i % 3 == 0:
                tasks.append(asyncio.create_task(poll_board(client, run_id, metrics, stop)))
            else:
                tasks.append(asyncio.create_task(poll_run(client, run_id, metrics, stop)))

        tasks.append(asyncio.create_task(teacher_stroke(client, run_id, token, metrics, stop)))

        print(f"Running load-smoke: {args.students} students, {args.duration}s...")
        await asyncio.sleep(args.duration)
        stop.set()
        await asyncio.gather(*tasks, return_exceptions=True)

    if not metrics.latencies:
        print("ERROR: No successful requests!")
        return

    p95 = statistics.quantiles(metrics.latencies, n=20)[18]
    print(f"Requests: {metrics.requests}")
    print(f"Errors:   {metrics.errors}")
    print(f"p95:      {p95:.1f} ms")
    print(f"mean:     {statistics.mean(metrics.latencies):.1f} ms")

    if metrics.errors > 0:
        print("FAIL: errors > 0")
    elif p95 >= 200:
        print(f"FAIL: p95 {p95:.1f}ms >= 200ms")
    else:
        print("PASS")


if __name__ == "__main__":
    asyncio.run(main())
