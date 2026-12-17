# WWII desktop calendar preview: hosted re-enable evidence

The 1440x900 WWII calendar probe failed when Chromium dispatched
`pointerover` after a repaint or focus scroll put a different card under a
stationary cursor. That card's hover preview replaced the focused American
occupation zone preview. [#99](https://github.com/caltseng/graphiti/pull/99)
reproduced the replacement and fixed the product: a stationary pointer no
longer takes over the focused card's preview, but moving it still opens a
hover preview. Both failure heads below predate that fix.

| Run/attempt | Probe result time (UTC, 2026-12-16) | Tested head | Hosted CPU | Probe result |
|---|---|---|---|---|
| [49883320142/1](https://github.com/caltseng/graphiti/actions/runs/49883320142/attempts/1) | 19:22:58 | `8705288a` | Intel Xeon Platinum 8573C | Zone preview timed out after 30 s |
| [49884562350/1](https://github.com/caltseng/graphiti/actions/runs/49884562350/attempts/1) | 19:29:22 | `3663c476` | Intel Xeon 6975P-C | Zone preview timed out after 30 s |
| [49885022489/1](https://github.com/caltseng/graphiti/actions/runs/49885022489/attempts/1) | 19:31:05 | `8705288a` | Intel Xeon 6975P-C | Passed |
| [49884562350/2](https://github.com/caltseng/graphiti/actions/runs/49884562350/attempts/2) | 19:34:09 | `3663c476` | Intel Xeon Platinum 8573C | Passed on rerun; not counted |

## Re-enable series

Every run below was a fresh dispatch (attempt 1) of `Timeline browser` on
`5a6494b9db7b2ffae6983a5c1fc591427cf0474b`, with the #99 product fix in its
ancestry and the same probe and assertions. Results and CPUs come from the
`Report quarantined Timeline browser tests` step, not the overall job
conclusion. All 32 attempts, in dispatch order, passed the probe. No reruns
or local runs count. One overall job failed, but its report shows this
probe passed; the first 26 passes also meet the criterion without that job.

| Run/attempt | Report time (UTC, 2026-12-17) | Hosted CPU | Probe |
|---|---|---|---|
| [49979393697/1][01] | 05:06:52 | AMD EPYC 9V74 | Pass |
| [49979397050/1][02] | 05:08:04 | AMD EPYC 7763 | Pass |
| [49979400165/1][03] | 05:08:03 | AMD EPYC 7763 | Pass |
| [49979403286/1][04] | 05:06:08 | AMD EPYC 9V45 | Pass |
| [49979406472/1][05] | 05:07:10 | Intel Xeon 6975P-C | Pass |
| [49979409556/1][06] | 05:08:17 | AMD EPYC 7763 | Pass |
| [49979413046/1][07] | 05:07:07 | Intel Xeon 6975P-C | Pass |
| [49979416359/1][08] | 05:07:06 | AMD EPYC 9V74 | Pass |
| [49979419136/1][09] | 05:07:41 | Intel Xeon Platinum 8573C | Pass |
| [49979422634/1][10] | 05:08:20 | AMD EPYC 7763 | Pass |
| [49979427401/1][11] | 05:07:54 | Intel Xeon Platinum 8573C | Pass |
| [49979430965/1][12] | 05:07:13 | Intel Xeon 6975P-C | Pass |
| [49979437211/1][13] | 05:07:13 | Intel Xeon 6975P-C | Pass |
| [49979441286/1][14] | 05:07:22 | AMD EPYC 9V74 | Pass |
| [49979443503/1][15] | 05:07:16 | Intel Xeon 6975P-C | Pass |
| [49979444705/1][16] | 05:07:28 | AMD EPYC 9V74 | Pass |
| [49979448146/1][17] | 05:07:29 | AMD EPYC 9V74 | Pass |
| [49979448311/1][18] | 05:07:14 | Intel Xeon 6973P-C | Pass |
| [49979452944/1][19] | 05:08:32 | AMD EPYC 7763 | Pass |
| [49979457306/1][20] | 05:08:27 | Intel Xeon Platinum 8573C | Pass |
| [49979461806/1][21] | 05:07:22 | Intel Xeon 6975P-C | Pass |
| [49979466239/1][22] | 05:07:39 | AMD EPYC 9V74 | Pass |
| [49979470418/1][23] | 05:07:34 | Intel Xeon 6975P-C | Pass |
| [49979475540/1][24] | 05:07:48 | AMD EPYC 9V74 | Pass |
| [49979479622/1][25] | 05:07:31 | Intel Xeon 6975P-C | Pass |
| [49979483791/1][26] | 05:08:36 | AMD EPYC 7763 | Pass |
| [49979487790/1][27] | 05:07:45 | AMD EPYC 9V45 | Pass (job failed) |
| [49979491828/1][28] | 05:08:39 | AMD EPYC 9V74 | Pass |
| [49979495762/1][29] | 05:09:25 | AMD EPYC 7763 | Pass |
| [49979499651/1][30] | 05:08:05 | AMD EPYC 9V45 | Pass |
| [49979503799/1][31] | 05:09:18 | Intel Xeon Platinum 8573C | Pass |
| [49979507696/1][32] | 05:10:09 | Intel Xeon Platinum 8573C | Pass |

[01]: https://github.com/caltseng/graphiti/actions/runs/49979393697/attempts/1
[02]: https://github.com/caltseng/graphiti/actions/runs/49979397050/attempts/1
[03]: https://github.com/caltseng/graphiti/actions/runs/49979400165/attempts/1
[04]: https://github.com/caltseng/graphiti/actions/runs/49979403286/attempts/1
[05]: https://github.com/caltseng/graphiti/actions/runs/49979406472/attempts/1
[06]: https://github.com/caltseng/graphiti/actions/runs/49979409556/attempts/1
[07]: https://github.com/caltseng/graphiti/actions/runs/49979413046/attempts/1
[08]: https://github.com/caltseng/graphiti/actions/runs/49979416359/attempts/1
[09]: https://github.com/caltseng/graphiti/actions/runs/49979419136/attempts/1
[10]: https://github.com/caltseng/graphiti/actions/runs/49979422634/attempts/1
[11]: https://github.com/caltseng/graphiti/actions/runs/49979427401/attempts/1
[12]: https://github.com/caltseng/graphiti/actions/runs/49979430965/attempts/1
[13]: https://github.com/caltseng/graphiti/actions/runs/49979437211/attempts/1
[14]: https://github.com/caltseng/graphiti/actions/runs/49979441286/attempts/1
[15]: https://github.com/caltseng/graphiti/actions/runs/49979443503/attempts/1
[16]: https://github.com/caltseng/graphiti/actions/runs/49979444705/attempts/1
[17]: https://github.com/caltseng/graphiti/actions/runs/49979448146/attempts/1
[18]: https://github.com/caltseng/graphiti/actions/runs/49979448311/attempts/1
[19]: https://github.com/caltseng/graphiti/actions/runs/49979452944/attempts/1
[20]: https://github.com/caltseng/graphiti/actions/runs/49979457306/attempts/1
[21]: https://github.com/caltseng/graphiti/actions/runs/49979461806/attempts/1
[22]: https://github.com/caltseng/graphiti/actions/runs/49979466239/attempts/1
[23]: https://github.com/caltseng/graphiti/actions/runs/49979470418/attempts/1
[24]: https://github.com/caltseng/graphiti/actions/runs/49979475540/attempts/1
[25]: https://github.com/caltseng/graphiti/actions/runs/49979479622/attempts/1
[26]: https://github.com/caltseng/graphiti/actions/runs/49979483791/attempts/1
[27]: https://github.com/caltseng/graphiti/actions/runs/49979487790/attempts/1
[28]: https://github.com/caltseng/graphiti/actions/runs/49979491828/attempts/1
[29]: https://github.com/caltseng/graphiti/actions/runs/49979495762/attempts/1
[30]: https://github.com/caltseng/graphiti/actions/runs/49979499651/attempts/1
[31]: https://github.com/caltseng/graphiti/actions/runs/49979503799/attempts/1
[32]: https://github.com/caltseng/graphiti/actions/runs/49979507696/attempts/1
