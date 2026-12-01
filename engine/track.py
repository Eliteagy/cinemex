"""Cinemex: follow a point of the picture (planar-ish tracking) so a motion stays "stuck" to the scene,
like the neon sign in the sky of the Miami reference.

Usage: python engine/track.py <video> <x> <y> [--box 0.12] [--step 3]
  x, y: the point at the first frame, fractions of the frame (0..1).
  --box: half-size of the area around the point used for features (fraction of the shorter side).
Prints one JSON object: {"fps": 30, "w": 1080, "h": 1920, "keys": [{"t": 0, "x": 0.5, "y": 0.3, "s": 1.0}, ...]}
  t: seconds from the start of the file; x, y: where the point is; s: scale vs the first frame.

How: corners (goodFeaturesToTrack) inside the box, Lucas-Kanade optical flow frame to frame with a
forward-backward check; the move is the median displacement of the good points, the scale the median
ratio of their distances to their centre. Points are found again when too few are left.
"""
import argparse
import json
import sys

import cv2
import numpy as np


def features(gray, cx, cy, half, mask_shape):
    h, w = mask_shape
    x0, x1 = int(max(0, cx - half)), int(min(w, cx + half))
    y0, y1 = int(max(0, cy - half)), int(min(h, cy + half))
    mask = np.zeros((h, w), np.uint8)
    mask[y0:y1, x0:x1] = 255
    pts = cv2.goodFeaturesToTrack(gray, maxCorners=120, qualityLevel=0.01, minDistance=5, mask=mask, blockSize=7)
    return pts if pts is not None else np.empty((0, 1, 2), np.float32)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("video")
    ap.add_argument("x", type=float)
    ap.add_argument("y", type=float)
    ap.add_argument("--box", type=float, default=0.12)
    ap.add_argument("--step", type=int, default=3)
    a = ap.parse_args()

    cap = cv2.VideoCapture(a.video)
    if not cap.isOpened():
        print(json.dumps({"error": "não consegui abrir o vídeo"}))
        return 1
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    ok, frame = cap.read()
    if not ok:
        print(json.dumps({"error": "vídeo vazio"}))
        return 1
    h, w = frame.shape[:2]
    # Work on a smaller copy (faster, steadier); positions are reported as fractions.
    k = 720.0 / max(w, h) if max(w, h) > 720 else 1.0
    small = lambda f: cv2.resize(f, (int(w * k), int(h * k)), interpolation=cv2.INTER_AREA) if k != 1.0 else f
    prev = cv2.cvtColor(small(frame), cv2.COLOR_BGR2GRAY)
    sh, sw = prev.shape
    cx, cy = a.x * sw, a.y * sh
    half = max(12.0, a.box * min(sw, sh))
    pts = features(prev, cx, cy, half, prev.shape)
    scale = 1.0
    keys = [{"t": 0.0, "x": round(a.x, 5), "y": round(a.y, 5), "s": 1.0}]
    n = 0
    lk = dict(winSize=(21, 21), maxLevel=3, criteria=(cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 30, 0.01))
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        n += 1
        gray = cv2.cvtColor(small(frame), cv2.COLOR_BGR2GRAY)
        if len(pts) >= 4:
            nxt, st, _ = cv2.calcOpticalFlowPyrLK(prev, gray, pts, None, **lk)
            back, st2, _ = cv2.calcOpticalFlowPyrLK(gray, prev, nxt, None, **lk)
            good = (st.ravel() == 1) & (st2.ravel() == 1) & (np.linalg.norm((pts - back).reshape(-1, 2), axis=1) < 1.0)
            p0 = pts.reshape(-1, 2)[good]
            p1 = nxt.reshape(-1, 2)[good]
            if len(p1) >= 4:
                d = np.median(p1 - p0, axis=0)
                c0, c1 = np.median(p0, axis=0), np.median(p1, axis=0)
                r0 = np.linalg.norm(p0 - c0, axis=1)
                r1 = np.linalg.norm(p1 - c1, axis=1)
                ok_r = r0 > 3
                ds = float(np.median(r1[ok_r] / r0[ok_r])) if ok_r.sum() >= 4 else 1.0
                ds = min(1.1, max(0.9, ds))
                # The tracked point moves with the patch: translate, then scale around the patch centre.
                cx = c1[0] + (cx - c0[0]) * ds
                cy = c1[1] + (cy - c0[1]) * ds
                scale *= ds
                half *= ds
                pts = p1.reshape(-1, 1, 2).astype(np.float32)
            else:
                pts = np.empty((0, 1, 2), np.float32)
        if len(pts) < 20:
            more = features(gray, cx, cy, max(12.0, half), gray.shape)
            pts = np.concatenate([pts, more]) if len(pts) else more
        prev = gray
        if n % a.step == 0:
            keys.append({"t": round(n / fps, 4), "x": round(float(cx) / sw, 5), "y": round(float(cy) / sh, 5), "s": round(float(scale), 4)})
    if n % a.step:
        keys.append({"t": round(n / fps, 4), "x": round(float(cx) / sw, 5), "y": round(float(cy) / sh, 5), "s": round(float(scale), 4)})
    print(json.dumps({"fps": fps, "w": w, "h": h, "keys": keys}))
    return 0


if __name__ == "__main__" and "--quad" not in sys.argv:
    sys.exit(main())


# ---------------------------------------------------------------- perspective (planar) tracking
def track_plane(video, quad, step=2):
    """Homographies of a flat surface (wall, floor, façade) from the first frame to each frame.
    quad: 4 corners (fractions) of the surface at the first frame. Keys every `step` frames with h as
    a 3x3 list in frame fractions (maps first-frame points to frame t)."""
    cap = cv2.VideoCapture(video)
    fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    ok, frame = cap.read()
    if not ok:
        return {"error": "vídeo vazio"}
    h0, w0 = frame.shape[:2]
    k = 960.0 / max(w0, h0) if max(w0, h0) > 960 else 1.0
    small = lambda f: cv2.resize(f, (int(w0 * k), int(h0 * k)), interpolation=cv2.INTER_AREA) if k != 1.0 else f
    prev = cv2.cvtColor(small(frame), cv2.COLOR_BGR2GRAY)
    sh, sw = prev.shape
    poly = np.array([[x * sw, y * sh] for x, y in quad], np.float32)

    def feats(gray, poly_px):
        mask = np.zeros(gray.shape, np.uint8)
        # A little bigger than the surface: more texture to hold on to.
        c = poly_px.mean(axis=0)
        grown = (c + (poly_px - c) * 1.25).astype(np.int32)
        cv2.fillConvexPoly(mask, grown, 255)
        p = cv2.goodFeaturesToTrack(gray, maxCorners=300, qualityLevel=0.005, minDistance=6, mask=mask, blockSize=7)
        return p if p is not None else np.empty((0, 1, 2), np.float32)

    S = np.diag([sw, sh, 1.0])
    Sinv = np.diag([1.0 / sw, 1.0 / sh, 1.0])
    total = np.eye(3)
    pts = feats(prev, poly)
    keys = [{"t": 0.0, "h": [1, 0, 0, 0, 1, 0, 0, 0, 1]}]
    lk = dict(winSize=(21, 21), maxLevel=3, criteria=(cv2.TERM_CRITERIA_EPS | cv2.TERM_CRITERIA_COUNT, 30, 0.01))
    n = 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        n += 1
        gray = cv2.cvtColor(small(frame), cv2.COLOR_BGR2GRAY)
        if len(pts) >= 8:
            nxt, st, _ = cv2.calcOpticalFlowPyrLK(prev, gray, pts, None, **lk)
            good = st.ravel() == 1
            p0 = pts.reshape(-1, 2)[good]
            p1 = nxt.reshape(-1, 2)[good]
            if len(p1) >= 8:
                Hs, inl = cv2.findHomography(p0, p1, cv2.RANSAC, 3.0)
                if Hs is not None:
                    total = Hs @ total
                    keep = inl.ravel() == 1 if inl is not None else np.ones(len(p1), bool)
                    pts = p1[keep].reshape(-1, 1, 2).astype(np.float32)
                else:
                    pts = p1.reshape(-1, 1, 2).astype(np.float32)
            else:
                pts = np.empty((0, 1, 2), np.float32)
        if len(pts) < 40:
            cur = cv2.perspectiveTransform(poly.reshape(-1, 1, 2), total).reshape(-1, 2)
            more = feats(gray, cur.astype(np.float32))
            pts = np.concatenate([pts, more]) if len(pts) else more
        prev = gray
        if n % step == 0:
            Hf = Sinv @ total @ S
            Hf = Hf / Hf[2, 2]
            keys.append({"t": round(n / fps, 4), "h": [round(float(v), 6) for v in Hf.ravel()]})
    return {"fps": fps, "w": w0, "h": h0, "keys": keys}


if __name__ == "__main__" and "--quad" in sys.argv:
    # usage: python engine/track.py <video> --quad x0,y0,x1,y1,x2,y2,x3,y3
    v = sys.argv[1]
    q = [float(x) for x in sys.argv[sys.argv.index("--quad") + 1].split(",")]
    print(json.dumps(track_plane(v, [(q[0], q[1]), (q[2], q[3]), (q[4], q[5]), (q[6], q[7])])))
