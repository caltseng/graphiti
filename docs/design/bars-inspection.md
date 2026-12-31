# Fixed bars: inspection

The chart has one scale and no zoom levels. The existing table is the main
surface; the value and bar together become a button, not a separate control.
The host can show details beside the chart without moving focus.

```text
Desktop                               Phone
             0             100                0        100
Measurements                          Measurements
Sample      Score      Notes          Sample  Score   Notes
First       [32             ]         First   [32       ]
            [====-----------]                 [==-------]
Second      [76             ]         Second  [76       ]
            [==========-----]                 [======---]
```

The selected button has a visible border and an accessible current state.
Focus uses a separate outline; on phones the button hit area is at least
44 px tall. Labels wrap rather than creating nested scrolling.

When a value has sources, the markers follow the value above either bar
orientation (or next to the value in text-only mode). The same layout applies
on desktop and phone, with wrapping when needed:

```text
Horizontal              Vertical          Text only
32 points [3][8]         32 points [3][8]  32 points [3][8]
====--------            100
                        |
                        # 0
```

The value and graphic still select the record. Each marker is a separate
link that follows the selection control in the tab order.

An empty series keeps the caption and shows the host's short empty message
instead of a scale. A singleton uses the same scale and button as a longer
series.

| Chromium viewport | Existing table | Inspection enabled |
| --- | --- | --- |
| 1440 x 900 | [Before](bars-inspection-before-1440.png) | [After](bars-inspection-1440.png) |
| 1227 x 870, device scale 1.5 | [Before](bars-inspection-before-1227.png) | [After](bars-inspection-1227.png) |
| 360 x 900, touch emulation | [Before](bars-inspection-before-360.png) | [After](bars-inspection-360.png) |
