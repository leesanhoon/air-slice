"""Cắt tấm 2x2 (nền trắng) thành sprite PNG nền trong suốt, căn vuông, 256px.
Dùng: python cut_sheet.py sheet.png tl tr bl br   (tên '-' = bỏ qua ô đó)
Nền trắng xoá bằng flood-fill từ mép ô, nên phần trắng bên trong quả (ruột táo) giữ nguyên.
"""
import sys
from collections import deque
import numpy as np
from PIL import Image, ImageFilter

OUT = '/home/leesanhoon/projects/air-slice/game/img/fruit/'


def remove_bg(img, tol=26):
    a = np.array(img.convert('RGBA'))
    h, w = a.shape[:2]
    rgb = a[:, :, :3].astype(int)
    white = rgb.min(axis=2) >= 255 - tol
    bg = np.zeros((h, w), bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if white[y, x]: bg[y, x] = True; q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if white[y, x] and not bg[y, x]: bg[y, x] = True; q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and white[ny, nx] and not bg[ny, nx]:
                bg[ny, nx] = True; q.append((ny, nx))
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    m = Image.fromarray(alpha).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
    a[:, :, 3] = np.array(m)
    return Image.fromarray(a)


def keep_largest(im):
    # bỏ mảng vụn chạm mép ô (vd đáy quả dứa lấn sang ô xoài); giữ mảng lớn + tia lửa/lấp lánh không chạm mép
    from scipy import ndimage
    a = np.array(im)
    m = a[:, :, 3] > 40
    lab, n = ndimage.label(m)
    if n <= 1: return im
    sizes = ndimage.sum(m, lab, range(1, n + 1))
    big = sizes.max()
    h, w = m.shape
    edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
    keep = np.zeros(n + 1, bool)
    for i, s in enumerate(sizes, 1):
        keep[i] = s == big or (i not in edge and s > big * 0.0005)
    mask = keep[lab] | (a[:, :, 3] <= 40) & ndimage.binary_dilation(keep[lab], iterations=3)
    a[:, :, 3] = np.where(mask, a[:, :, 3], 0)
    return Image.fromarray(a)


def save(cell, name, size=256):
    im = keep_largest(remove_bg(cell))
    bb = im.getbbox()
    im = im.crop(bb)
    w, h = im.size; s = max(w, h)
    sq = Image.new('RGBA', (s, s), (0, 0, 0, 0)); sq.paste(im, ((s - w) // 2, (s - h) // 2))
    sq = sq.resize((size, size), Image.LANCZOS)
    sq.save(OUT + name + '.png', optimize=True)
    print('saved', name, bb)


if __name__ == '__main__':
    src = Image.open(sys.argv[1]).convert('RGB')
    W, H = src.size
    names = sys.argv[2:6]
    boxes = [(0, 0, W // 2, H // 2), (W // 2, 0, W, H // 2), (0, H // 2, W // 2, H), (W // 2, H // 2, W, H)]
    for n, b in zip(names, boxes):
        if n != '-': save(src.crop(b), n)
