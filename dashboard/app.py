"""
CourtIntel analyst dashboard.

    streamlit run dashboard/app.py

Upload and analyse a clip, then dig into teams, players, highlights and matchups. Reads only the
pipeline output in data/matches/ (the same files the React app uses).
"""
import base64
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import plotly.graph_objects as go
import streamlit as st

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
DATA = ROOT / "data" / "matches"
UPLOADS = ROOT / "input_videos" / "uploads"
FONTS = ROOT / "frontend" / "node_modules" / "@fontsource" / "barlow-condensed" / "files"

NIGHT, PANEL, RAISED, LINE = "#0f1012", "#17181b", "#1f2024", "#2c2d31"
CHALK, DIM, FAINT, BALL, LED = "#efeae0", "#a19e96", "#66645f", "#ff6b2c", "#ffb547"
WOOD, PLANK_PAINT = "#c98c52", "#7d2f1c"
ZONE_LABELS = {"Rim": "At the rim", "Paint": "Paint", "Mid_Range": "Mid-range",
               "Corner_3PT": "Corner three", "Above_Break_3PT": "Above the break"}
BAND_COLORS = {"walk": "#3a3b40", "jog": "#7b6a4e", "run": LED, "sprint": BALL}
DISPLAY = '"Barlow Condensed", "Arial Narrow", "Roboto Condensed", sans-serif'

st.set_page_config(page_title="CourtIntel", layout="wide", initial_sidebar_state="expanded")


def font_faces():
    """Embed the display font from the frontend's npm packages when they are installed (no CDN)."""
    css = []
    for weight in (600, 700, 800):
        f = FONTS / f"barlow-condensed-latin-{weight}-normal.woff2"
        if f.exists():
            data = base64.b64encode(f.read_bytes()).decode()
            css.append(f"@font-face {{ font-family: 'Barlow Condensed'; font-weight: {weight}; "
                       f"src: url(data:font/woff2;base64,{data}) format('woff2'); }}")
    return "\n".join(css)


st.markdown(f"""
<style>
  {font_faces()}
  .block-container {{ padding-top: 1.6rem; max-width: 1320px; }}
  h1, h2, h3 {{ font-family: {DISPLAY} !important; text-transform: uppercase; font-weight: 800 !important;
               letter-spacing: .01em; line-height: 1 !important; }}
  h1 {{ font-size: 3.3rem !important; }}
  h2 {{ font-size: 2.1rem !important; }}
  .kicker {{ font-family: {DISPLAY}; text-transform: uppercase; letter-spacing: .14em; font-size: 13px;
             font-weight: 600; color: {DIM}; }}
  .kicker.hot {{ color: {BALL}; }}
  .num, [data-testid="stMetricValue"] {{ font-variant-numeric: tabular-nums; }}
  .board {{ display: grid; grid-template-columns: 1fr auto 1fr; background: {PANEL}; border: 1px solid {LINE};
            border-radius: 4px; overflow: hidden; margin: .4rem 0 1.2rem; }}
  .team {{ padding: 16px 26px; position: relative; }}
  .team.right {{ text-align: right; }}
  .bar {{ position: absolute; top: 0; bottom: 0; width: 6px; }}
  .team .name {{ font-family: {DISPLAY}; text-transform: uppercase; font-weight: 700; font-size: 1.3rem; }}
  .team .big {{ font-family: {DISPLAY}; font-weight: 800; font-size: 3.4rem; line-height: 1; }}
  .team .stats {{ display: flex; gap: 22px; margin-top: 8px; }}
  .team.right .stats {{ justify-content: flex-end; }}
  .stat b {{ display: block; font-family: {DISPLAY}; font-size: 1.25rem; font-weight: 700; color: {CHALK}; }}
  .stat span {{ font-family: {DISPLAY}; text-transform: uppercase; letter-spacing: .12em; font-size: 10px; color: {DIM}; }}
  .clock {{ padding: 16px 40px; border-left: 1px solid {LINE}; border-right: 1px solid {LINE}; background: #121315;
            text-align: center; display: flex; flex-direction: column; justify-content: center; }}
  .led {{ font-family: {DISPLAY}; color: {LED}; font-weight: 700; font-size: 2.6rem; line-height: 1;
          text-shadow: 0 0 12px rgba(255,181,71,.35); font-variant-numeric: tabular-nums; }}
  .moment {{ background: {PANEL}; border: 1px solid {LINE}; border-radius: 4px; padding: 14px 16px; margin-bottom: 10px; }}
  .moment .title {{ font-family: {DISPLAY}; text-transform: uppercase; font-weight: 800; font-size: 1.6rem; line-height: 1.05; }}
  .moment .score {{ font-family: {DISPLAY}; font-weight: 800; font-size: 2.2rem; color: {BALL}; float: right; line-height: 1; }}
  .moment ul {{ margin: .4rem 0 0 1rem; padding: 0; font-size: .92rem; }}
  .tag {{ display: inline-block; background: {RAISED}; color: {DIM}; font-size: 11px; padding: 1px 7px; border-radius: 2px; margin: 6px 4px 0 0; }}
  [data-testid="stSidebar"] {{ border-right: 1px solid {LINE}; }}
  .stTabs [data-baseweb="tab"] {{ font-family: {DISPLAY}; text-transform: uppercase; letter-spacing: .1em; font-weight: 700; font-size: 15px; }}
  hr {{ border-color: {LINE}; }}
</style>
""", unsafe_allow_html=True)


# ----------------------------------------------------------------------------- data

@st.cache_data(show_spinner=False)
def load_index(_mtime):
    path = DATA / "index.json"
    return json.loads(path.read_text()) if path.exists() else []


@st.cache_data(show_spinner=False)
def load_match(match_id, _mtime):
    return json.loads((DATA / match_id / "match.json").read_text())


def mtime(p):
    return p.stat().st_mtime if p.exists() else 0


def luminance(hex_color):
    rgb = [int(hex_color[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    lin = [c / 12.92 if c <= 0.03928 else ((c + 0.055) / 1.055) ** 2.4 for c in rgb]
    return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]


def team_color(m, t):
    return m["teams"].get(str(t), {}).get("color", "#6b6a66")


def chart_color(m, t):
    """Very dark kits are lifted towards grey so they stay visible on the dark background."""
    c = team_color(m, t)
    if luminance(c) >= 0.06:
        return c
    r, g, b = (int(c[i:i + 2], 16) for i in (1, 3, 5))
    return "#%02x%02x%02x" % tuple(round(v + (200 - v) * 0.5) for v in (r, g, b))


def fmt(v, digits=1):
    return "–" if v is None else f"{v:.{digits}f}"


def fmt_time(s):
    return f"{int(s // 60)}:{s % 60:04.1f}"


# ----------------------------------------------------------------------------- charts

def layout(fig, height, legend=False):
    fig.update_layout(
        height=height, margin=dict(l=8, r=8, t=8, b=8), paper_bgcolor=PANEL, plot_bgcolor=PANEL,
        font=dict(family="Barlow, -apple-system, Segoe UI, Helvetica, Arial, sans-serif", color=CHALK, size=12),
        showlegend=legend, legend=dict(orientation="h", y=1.08, x=0, bgcolor="rgba(0,0,0,0)"),
        hoverlabel=dict(bgcolor=RAISED, bordercolor=LINE, font=dict(color=CHALK)),
    )
    fig.update_xaxes(gridcolor=LINE, zeroline=False, color=FAINT)
    fig.update_yaxes(gridcolor=LINE, zeroline=False, color=FAINT)
    return fig


def court_figure(height=330, wood=False):
    """FIBA court in metres as Plotly shapes; wood floor or a dark floor for heatmaps."""
    fig = go.Figure()
    line = dict(color="#fbf6ec" if wood else "rgba(239,234,224,.28)", width=1.4 if wood else 1)
    floor = WOOD if wood else "#1a1b1e"
    paint = PLANK_PAINT if wood else "rgba(239,234,224,.035)"
    shapes = [dict(type="rect", x0=-0.8, y0=-0.8, x1=28.8, y1=15.8, fillcolor="#3a2415" if wood else "#141517",
                   line=dict(width=0), layer="below"),
              dict(type="rect", x0=0, y0=0, x1=28, y1=15, fillcolor=floor, line=line, layer="below"),
              dict(type="line", x0=14, y0=0, x1=14, y1=15, line=line),
              dict(type="circle", x0=12.2, y0=5.7, x1=15.8, y1=9.3, line=line, fillcolor=paint)]
    for x0, s in ((0, 1), (28, -1)):
        shapes.append(dict(type="rect", x0=x0, y0=5.05, x1=x0 + s * 5.8, y1=9.95, line=line, fillcolor=paint, layer="below"))
        hoop = x0 + s * 1.575
        dx = np.sqrt(6.75 ** 2 - 6.6 ** 2)
        for y in (0.9, 14.1):
            shapes.append(dict(type="line", x0=x0, y0=y, x1=hoop + s * dx, y1=y, line=line))
        a = np.linspace(-np.arctan2(6.6, dx), np.arctan2(6.6, dx), 60)
        fig.add_trace(go.Scatter(x=hoop + s * 6.75 * np.cos(a), y=7.5 + 6.75 * np.sin(a), mode="lines",
                                 line=line, hoverinfo="skip", showlegend=False))
        shapes.append(dict(type="circle", x0=hoop - .23, y0=7.27, x1=hoop + .23, y1=7.73, line=dict(color=BALL, width=1.5)))
    fig.update_layout(shapes=shapes)
    fig.update_xaxes(range=[-0.8, 28.8], visible=False, fixedrange=True)
    fig.update_yaxes(range=[15.8, -0.8], visible=False, fixedrange=True, scaleanchor="x")
    return layout(fig, height)


def heat_figure(positions, color=BALL, height=330):
    fig = court_figure(height)
    if positions:
        xs, ys = zip(*positions)
        fig.add_trace(go.Histogram2d(
            x=xs, y=ys, xbins=dict(start=0, end=28, size=1), ybins=dict(start=0, end=15, size=1),
            colorscale=[[0, "rgba(0,0,0,0)"], [0.001, _rgba(color, .15)], [1, _rgba(color, .95)]],
            showscale=False, hovertemplate="%{z} samples<extra></extra>"))
    return fig


def _rgba(hex_color, a):
    r, g, b = (int(hex_color[i:i + 2], 16) for i in (1, 3, 5))
    return f"rgba({r},{g},{b},{a})"


def smooth(vals, k):
    out = []
    for i, v in enumerate(vals):
        if v is None:
            out.append(None)
            continue
        win = [x for x in vals[max(0, i - k):i + k + 1] if x is not None]
        out.append(sum(win) / len(win))
    return out


def team_lines(m, series_by_team, ytitle, height=250):
    fig = go.Figure()
    fps = m["source"]["fps"]
    for t in ("1", "2"):
        ys = smooth(series_by_team[t], int(fps / 4))
        xs = [i / fps for i in range(len(ys))]
        fig.add_trace(go.Scatter(x=xs, y=ys, mode="lines", name=m["teams"][t]["name"], connectgaps=False,
                                 line=dict(color=chart_color(m, t), width=2.4),
                                 hovertemplate="%{x:.1f} s · %{y:.1f}<extra>%{fullData.name}</extra>"))
    fig.update_xaxes(title_text="seconds")
    fig.update_yaxes(title_text=ytitle, rangemode="tozero")
    return layout(fig, height, legend=True)


def pulse_figure(m, height=200):
    curve = m["series"].get("excitement", [])
    fig = go.Figure()
    if curve:
        xs, ys = zip(*curve)
        fig.add_trace(go.Scatter(x=xs, y=ys, mode="lines", fill="tozeroy", line=dict(color=BALL, width=2),
                                 fillcolor=_rgba(BALL, .22), hovertemplate="%{x:.1f} s · pulse %{y:.0f}<extra></extra>"))
    for h in m.get("highlights", []):
        fig.add_vrect(x0=h["start_t"], x1=h["end_t"], fillcolor=BALL, opacity=0.08, line_width=0)
        fig.add_annotation(x=h["t"], y=100, text=f"<b>{h['rank']}</b>", showarrow=False, font=dict(color=BALL, size=13))
    for e in m["events"]:
        fig.add_vline(x=e["t"], line=dict(color=CHALK if e["type"] == "pass" else BALL, width=1, dash="dot"))
    fig.update_yaxes(range=[0, 105], title_text="pulse")
    fig.update_xaxes(title_text="seconds", range=[0, m["source"]["duration_s"]])
    return layout(fig, height)


def radar_figure(m, p, height=330):
    axes = [("Top speed", "top_speed_kmh"), ("Work rate", "work_rate_m_per_min"), ("Hi-int. dist", "hi_distance_m"),
            ("Paint trips", "paint_touches"), ("Space", "space_m"), ("Ball time", "possession_s")]
    vals, labels = [], []
    for label, key in axes:
        pool = [q[key] for q in m["players"] if q.get(key) is not None]
        v = p.get(key)
        lo, hi = (min(pool), max(pool)) if pool else (0, 0)
        vals.append(0 if v is None else 0.5 if hi == lo else 0.08 + 0.92 * (v - lo) / (hi - lo))
        labels.append(f"{label}<br><span style='color:{CHALK}'>{fmt(v, 1) if isinstance(v, float) else v if v is not None else '–'}</span>")
    color = chart_color(m, p["team"])
    fig = go.Figure(go.Scatterpolar(r=vals + vals[:1], theta=labels + labels[:1], fill="toself",
                                    line=dict(color=color, width=2), fillcolor=_rgba(color, .28), hoverinfo="skip"))
    fig.update_layout(polar=dict(bgcolor=PANEL, radialaxis=dict(range=[0, 1], visible=False),
                                 angularaxis=dict(gridcolor=LINE, linecolor=LINE, tickfont=dict(color=DIM, size=11))))
    return layout(fig, height)


def matchup_figure(m, height=360):
    fig = court_figure(height, wood=True)
    avg = {}
    for p in m["players"]:
        if p["positions"]:
            arr = np.array(p["positions"])
            avg[p["id"]] = (arr[:, 0].mean(), arr[:, 1].mean(), p["team"])
    for p in m["players"]:
        if p.get("matchup") and p["id"] in avg and p["matchup"]["opponent"] in avg:
            a, b = avg[p["id"]], avg[p["matchup"]["opponent"]]
            fig.add_trace(go.Scatter(x=[a[0], b[0]], y=[a[1], b[1]], mode="lines", hoverinfo="skip",
                                     line=dict(color="#14120f", width=2, dash="dot"), showlegend=False))
    for t in (1, 2):
        pts = [(pid, x, y) for pid, (x, y, tt) in avg.items() if tt == t]
        if pts:
            c = team_color(m, t)
            fig.add_trace(go.Scatter(
                x=[q[1] for q in pts], y=[q[2] for q in pts], mode="markers+text", text=[str(q[0]) for q in pts],
                textfont=dict(color="#14120f" if luminance(c) > .3 else CHALK, size=11, family=DISPLAY),
                marker=dict(size=24, color=c, line=dict(color="#14120f", width=1.5)), showlegend=False,
                hovertemplate="#%{text}<extra></extra>"))
    return fig


# ----------------------------------------------------------------------------- sidebar

index = load_index(mtime(DATA / "index.json"))

with st.sidebar:
    st.markdown(f"<div style='font-family:{DISPLAY};font-weight:800;font-size:1.7rem;letter-spacing:.03em'>"
                f"COURT<span style='color:{BALL}'>INTEL</span></div>"
                f"<div class='kicker' style='margin-bottom:1rem'>Analyst desk</div>", unsafe_allow_html=True)
    choice = None
    if index:
        titles = {m["id"]: m["title"] for m in index}
        default = st.session_state.get("select_id", index[0]["id"])
        ids = list(titles)
        choice = st.radio("Analysed clips", ids, index=ids.index(default) if default in ids else 0,
                          format_func=lambda i: titles[i])

    st.divider()
    st.markdown("<div class='kicker hot'>Analyse a new clip</div>", unsafe_allow_html=True)
    st.caption("Short clips work best (a few seconds to a couple of minutes). "
               "Processing takes roughly 30× the clip length on a laptop GPU.")
    upload = st.file_uploader("Video file", type=["mp4", "mov", "m4v", "webm"], label_visibility="collapsed")
    title = st.text_input("Title", placeholder="e.g. Second half, possession 3")
    if st.button("Analyse", type="primary", disabled=upload is None, use_container_width=True):
        UPLOADS.mkdir(parents=True, exist_ok=True)
        dest = UPLOADS / Path(upload.name).name
        dest.write_bytes(upload.getbuffer())
        from pipeline.run import analyze_video  # imports torch/ultralytics only when needed

        bar = st.progress(0.0, text="Starting…")
        labels = {"detect": "Detecting players, ball and court", "render": "Rendering annotated video"}

        def progress(stage, done, total):
            base = 0.0 if stage == "detect" else 0.85
            span = 0.85 if stage == "detect" else 0.15
            bar.progress(min(1.0, base + span * done / max(total, 1)), text=f"{labels[stage]} · {done}/{total} frames")

        try:
            m = analyze_video(str(dest), title or None, progress=progress)
        except Exception as e:  # surface the reason instead of a stack trace in the sidebar
            bar.empty()
            st.error(f"Analysis failed: {e}")
        else:
            st.session_state["select_id"] = m["id"]
            st.cache_data.clear()
            st.rerun()

if not index:
    st.title("No analysed clips yet")
    st.write("Upload a clip in the sidebar, or run the pipeline from a terminal:")
    st.code("python main.py input_videos/superliga_broadcast.mp4", language="bash")
    st.stop()

m = load_match(choice, mtime(DATA / choice / "match.json"))
fps = m["source"]["fps"]
players = m["players"]
highlights = m.get("highlights", [])

# ----------------------------------------------------------------------------- header + scoreboard

st.markdown(f"<div class='kicker'>{m['source']['duration_s']:.1f} s · {len(players)} players tracked</div>",
            unsafe_allow_html=True)
st.title(m["title"])


def team_block(t, right):
    s = m["team_summary"][t]
    color = team_color(m, t)
    edge = "box-shadow: inset 0 0 0 1px rgba(239,234,224,.6);" if luminance(color) < .06 else ""
    if s["possession_pct"] is not None:
        big, label = f"{round(s['possession_pct'])}%", "possession"
    else:
        big, label = f"{s['possession_s']:.1f}<span style='font-size:1.4rem;color:{DIM}'>s</span>", "ball held"
    stats = [("Passes", s["passes"]), ("Steals", s["interceptions"]), ("Paint", s.get("paint_touches", 0)),
             ("Dist m", fmt(s["distance_m"], 0))]
    if right:
        stats = stats[::-1]
    stat_html = "".join(f"<div class='stat'><span>{k}</span><b>{v}</b></div>" for k, v in stats)
    side = "right:0" if right else "left:0"
    return (f"<div class='team {'right' if right else ''}'><div class='bar' style='{side};background:{color};{edge}'></div>"
            f"<div class='name'>{m['teams'][t]['name']}</div>"
            f"<div><span class='big num'>{big}</span> <span class='kicker'>{label}</span></div>"
            f"<div class='stats'>{stat_html}</div></div>")


top = highlights[0]["score"] if highlights else 0
st.markdown(
    f"<div class='board'>{team_block('1', False)}"
    f"<div class='clock'><span class='kicker' style='font-size:11px'>Clip length</span>"
    f"<span class='led'>{fmt_time(m['source']['duration_s'])}</span>"
    f"<span class='kicker' style='font-size:11px;margin-top:8px'>Top moment {top}</span></div>"
    f"{team_block('2', True)}</div>", unsafe_allow_html=True)

# ----------------------------------------------------------------------------- tabs

tab_game, tab_high, tab_players, tab_teams, tab_match = st.tabs(
    ["Overview", f"Highlights ({len(highlights)})", "Players", "Team play", "Ball & matchups"])

with tab_game:
    vcol, ccol = st.columns([1.35, 1], gap="large")
    with vcol:
        view = st.radio("Video", ["With overlays", "Clean feed"], horizontal=True, label_visibility="collapsed")
        video_path = DATA / m["id"] / m["media"]["annotated" if view == "With overlays" else "original"]
        if video_path.exists():
            st.video(str(video_path))
        else:
            st.info("This clip was analysed without rendering video (`--no-video`).")
    with ccol:
        st.markdown("<div class='kicker'>Pulse: how much is happening, second by second</div>", unsafe_allow_html=True)
        st.plotly_chart(pulse_figure(m), use_container_width=True, config={"displayModeBar": False})
        st.markdown("<div class='kicker' style='margin-top:.6rem'>Team comparison</div>", unsafe_allow_html=True)
        ts = m["team_summary"]
        rows = [("Court control %", "court_control_pct"), ("Distance (m)", "distance_m"), ("Bursts", "bursts"),
                ("Paint trips", "paint_touches"), ("Fast runs", "hi_runs"), ("Spacing (m²)", "avg_spacing_m2"), ("Width (m)", "avg_width_m"), ("Depth (m)", "avg_depth_m")]
        fig = go.Figure()
        for t, sign in (("1", -1), ("2", 1)):
            vals = [ts[t].get(k) or 0 for _, k in rows]
            mx = [max(ts["1"].get(k) or 0, ts["2"].get(k) or 0) or 1 for _, k in rows]
            fig.add_trace(go.Bar(y=[r[0] for r in rows], x=[sign * v / x for v, x in zip(vals, mx)], orientation="h",
                                 marker_color=chart_color(m, t), name=m["teams"][t]["name"],
                                 text=[fmt(v, 1) if isinstance(v, float) else v for v in vals], textposition="outside",
                                 hoverinfo="skip"))
        fig.update_layout(barmode="relative")
        fig.update_xaxes(visible=False, range=[-1.45, 1.45])
        fig.update_yaxes(autorange="reversed")
        st.plotly_chart(layout(fig, 320, legend=True), use_container_width=True, config={"displayModeBar": False})

with tab_high:
    if not highlights:
        st.markdown("### No highlights")
        st.write("Nothing in this clip scored as a highlight.")
    else:
        hcol, vcol = st.columns([1, 1.25], gap="large")
        with hcol:
            pick = st.radio("Moment", [h["rank"] for h in highlights], horizontal=True,
                            format_func=lambda r: f"#{r}", label_visibility="collapsed")
            for h in highlights:
                tags = "".join(f"<span class='tag'>{k} {round(v * 100)}</span>" for k, v in h["components"].items())
                reasons = "".join(f"<li>{r}</li>" for r in h["reasons"])
                border = f"border-color:{BALL}" if h["rank"] == pick else ""
                st.markdown(f"<div class='moment' style='{border}'><span class='score'>{h['score']}</span>"
                            f"<div class='kicker {'hot' if h['tier'] == 'Top play' else ''}'>#{h['rank']} · {h['tier']} · "
                            f"{fmt_time(h['start_t'])}–{fmt_time(h['end_t'])}</div>"
                            f"<div class='title'>{h['title']}</div><ul>{reasons}</ul>{tags}</div>", unsafe_allow_html=True)
        with vcol:
            h = next(x for x in highlights if x["rank"] == pick)
            video_path = DATA / m["id"] / m["media"]["annotated"]
            if video_path.exists():
                st.video(str(video_path), start_time=int(h["start_t"]))

table = pd.DataFrame([{
    "ID": p["id"], "Team": m["teams"].get(str(p["team"]), {}).get("name", "–"),
    "On screen (s)": p["seconds_visible"], "Distance (m)": p["distance_m"],
    "Top km/h": p["top_speed_kmh"], "Avg km/h": p["avg_speed_kmh"], "m/min": p.get("work_rate_m_per_min"),
    "Fast runs": p.get("hi_runs"), "Bursts": p.get("bursts"), "Paint trips": p.get("paint_touches"),
    "Owned (m²)": p.get("space_owned_m2"), "Space (m)": p.get("space_m"), "Touches": p.get("ball_touches"),
    "Ball (s)": p["possession_s"], "Passes": p["passes_made"], "Steals": p["interceptions"],
} for p in players])

with tab_players:
    if table.empty:
        st.write("No player was tracked for more than a second.")
    else:
        st.dataframe(
            table.sort_values("Distance (m)", ascending=False), hide_index=True, use_container_width=True,
            column_config={
                "ID": st.column_config.NumberColumn(format="#%d"),
                "Distance (m)": st.column_config.ProgressColumn(format="%.1f", min_value=0,
                                                                max_value=float(table["Distance (m)"].max() or 1)),
            })
        st.download_button("Download CSV", table.to_csv(index=False).encode(), f"{m['id']}-players.csv", "text/csv")

        c1, c2 = st.columns(2, gap="large")
        order = sorted(players, key=lambda p: p["distance_m"])
        with c1:
            st.markdown("<div class='kicker'>Distance covered (m)</div>", unsafe_allow_html=True)
            fig = go.Figure(go.Bar(x=[p["distance_m"] for p in order], y=[f"#{p['id']}" for p in order], orientation="h",
                                   marker_color=[chart_color(m, p["team"]) for p in order],
                                   hovertemplate="%{y}: %{x:.1f} m<extra></extra>"))
            st.plotly_chart(layout(fig, 30 + 22 * len(order)), use_container_width=True, config={"displayModeBar": False})
        with c2:
            st.markdown("<div class='kicker'>Time in each speed band (s)</div>", unsafe_allow_html=True)
            fig = go.Figure()
            for band, color in BAND_COLORS.items():
                fig.add_trace(go.Bar(x=[p["speed_bands_s"][band] for p in order], y=[f"#{p['id']}" for p in order],
                                     orientation="h", name=band, marker_color=color,
                                     hovertemplate="%{y} " + band + ": %{x} s<extra></extra>"))
            fig.update_layout(barmode="stack")
            st.plotly_chart(layout(fig, 30 + 22 * len(order), legend=True), use_container_width=True, config={"displayModeBar": False})

        st.divider()
        pid = st.selectbox("Player profile", [p["id"] for p in players], format_func=lambda i: f"#{i}")
        p = next(x for x in players if x["id"] == pid)
        a, b, c = st.columns([1, 1.25, 1], gap="large")
        with a:
            st.markdown(f"<div class='kicker'>#{pid} in this clip</div>", unsafe_allow_html=True)
            st.plotly_chart(radar_figure(m, p), use_container_width=True, config={"displayModeBar": False})
        with b:
            st.markdown(f"<div class='kicker'>Where #{pid} was</div>", unsafe_allow_html=True)
            st.plotly_chart(heat_figure(p["positions"], chart_color(m, p["team"])), use_container_width=True,
                            config={"displayModeBar": False})
            series = p["speed_series"]
            xs, ys, prev = [], [], None
            for f, v in series:
                if prev is not None and f - prev > fps / 2:
                    xs.append(None)
                    ys.append(None)
                xs.append(f / fps)
                ys.append(v)
                prev = f
            fig = go.Figure(go.Scatter(x=xs, y=ys, mode="lines", fill="tozeroy", line=dict(color=BALL, width=2),
                                       fillcolor=_rgba(BALL, .18), hovertemplate="%{x:.1f} s · %{y:.1f} km/h<extra></extra>"))
            fig.update_yaxes(title_text="km/h", rangemode="tozero")
            st.plotly_chart(layout(fig, 200), use_container_width=True, config={"displayModeBar": False})
        with c:
            st.metric("Distance", f"{p['distance_m']:.1f} m")
            st.metric("Top speed", f"{fmt(p['top_speed_kmh'])} km/h")
            st.metric("Work rate", f"{fmt(p.get('work_rate_m_per_min'), 0)} m/min")
            mu = p.get("matchup")
            st.markdown("<div class='kicker'>Closest opponent</div>", unsafe_allow_html=True)
            st.write(f"#{mu['opponent']} for {mu['seconds']} s, {mu['avg_distance_m']} m apart on average" if mu
                     else "No opponent stayed within 3 m for a full second.")
            zones = pd.DataFrame({"Zone": [ZONE_LABELS[k] for k in p["zones_pct"]], "%": list(p["zones_pct"].values())})
            st.dataframe(zones, hide_index=True, use_container_width=True,
                         column_config={"%": st.column_config.ProgressColumn(format="%.0f%%", min_value=0, max_value=100)})

with tab_teams:
    shape = m["series"].get("shape", {"1": [], "2": []})
    c1, c2 = st.columns(2, gap="large")
    with c1:
        st.markdown("<div class='kicker'>Spacing: area covered by each team (m²)</div>", unsafe_allow_html=True)
        st.plotly_chart(team_lines(m, m["series"]["spacing_m2"], "m²"), use_container_width=True, config={"displayModeBar": False})
    with c2:
        st.markdown("<div class='kicker'>Width, sideline to sideline (m)</div>", unsafe_allow_html=True)
        st.plotly_chart(team_lines(m, {t: [None if v is None else v[2] for v in shape[t]] for t in ("1", "2")}, "m"),
                        use_container_width=True, config={"displayModeBar": False})
    control = m["series"].get("court_control_pct")
    pressure = m["series"].get("ball_pressure_m")
    if control or pressure:
        c1, c2 = st.columns(2, gap="large")
        with c1:
            st.markdown("<div class='kicker'>Court control: share of the floor closest to each team (%)</div>", unsafe_allow_html=True)
            if control:
                st.plotly_chart(team_lines(m, control, "%"), use_container_width=True, config={"displayModeBar": False})
        with c2:
            st.markdown("<div class='kicker'>Pressure on the ball: holder to nearest defender (m)</div>", unsafe_allow_html=True)
            if pressure and any(v is not None for v in pressure):
                fps = m["source"]["fps"]
                fig = go.Figure(go.Scatter(x=[f / fps for f in range(len(pressure))], y=pressure, mode="lines",
                                           line=dict(color=BALL, width=2), connectgaps=False, hoverinfo="skip"))
                st.plotly_chart(layout(fig, 250), use_container_width=True, config={"displayModeBar": False})
            else:
                st.write("No mapped player held the ball long enough to measure pressure.")
    c1, c2 = st.columns(2, gap="large")
    for col, t in zip((c1, c2), ("1", "2")):
        with col:
            st.markdown(f"<div class='kicker'>{m['teams'][t]['name']}: where the team played</div>", unsafe_allow_html=True)
            pos = [q for p in players if str(p["team"]) == t for q in p["positions"]]
            st.plotly_chart(heat_figure(pos, chart_color(m, t)), use_container_width=True, config={"displayModeBar": False})
    st.markdown("<div class='kicker'>Transitions (whole team moving up the floor at 2.5 m/s or more)</div>", unsafe_allow_html=True)
    if m.get("transitions"):
        st.dataframe(pd.DataFrame([{"Time": fmt_time(r["t"]), "Team": m["teams"][str(r["team"])]["name"],
                                    "Direction": r["direction"], "Duration (s)": r["duration_s"], "Peak (m/s)": r["peak_mps"]}
                                   for r in m["transitions"]]), hide_index=True, use_container_width=True)
    else:
        st.write("No team moved up the floor that fast for long enough in this clip.")

with tab_match:
    ball = m.get("ball")
    if ball:
        st.markdown("<div class='kicker'>The ball on the court</div>", unsafe_allow_html=True)
        b2, b3, b4, b5 = st.columns(4)
        b2.metric("Travelled", f"{fmt(ball['travel_m'])} m")
        b3.metric("Left half", f"{fmt(ball['zone_s']['left_half'])} s")
        b4.metric("Right half", f"{fmt(ball['zone_s']['right_half'])} s")
        b5.metric("In the paint", f"{fmt(ball['zone_s']['paint'])} s")
        bpos = [f["b"][:2] for f in m["frames"] if f.get("b")]
        if bpos:
            st.plotly_chart(heat_figure(bpos, BALL), use_container_width=True, config={"displayModeBar": False})
    c1, c2 = st.columns([1.35, 1], gap="large")
    with c1:
        st.plotly_chart(matchup_figure(m), use_container_width=True, config={"displayModeBar": False})
        st.caption("Dots: each player's average spot. Dotted: the opponent they stayed closest to.")
    with c2:
        rows = [{"Player": f"#{p['id']}", "Team": m["teams"].get(str(p["team"]), {}).get("name", "–"),
                 "Closest opponent": f"#{p['matchup']['opponent']}", "Together (s)": p["matchup"]["seconds"],
                 "Avg gap (m)": p["matchup"]["avg_distance_m"]} for p in players if p.get("matchup")]
        if rows:
            st.dataframe(pd.DataFrame(rows), hide_index=True, use_container_width=True)
        else:
            st.write("No pair stayed within 3 m for a full second.")
        st.markdown("<div class='kicker' style='margin-top:1rem'>Events</div>", unsafe_allow_html=True)
        if m["events"]:
            st.dataframe(pd.DataFrame([{"Time": fmt_time(e["t"]), "Event": e["type"].capitalize(), "From": f"#{e['from']}",
                                        "To": f"#{e['to']}", "Length (m)": e["distance_m"]} for e in m["events"]]),
                         hide_index=True, use_container_width=True)
        else:
            st.write("No passes or steals in this clip.")

st.divider()
st.caption("The React app in `frontend/` reads the same data and adds the live film room, "
           "the player / coach / scout views and the Arcade.")
