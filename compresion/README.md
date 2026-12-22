# MERY_Y_CARLOS V33

Lossless context-mixing text compressor written in C. Free to download, build and verify.

- `MERY_Y_CARLOS_V33.c` — source, 191,738 bytes, sha256 `a4121627ee5cdce1077ad94ddecb73f16afe705d67c97adedd0eddfc692fc6c9`
- `MERY_Y_CARLOS_V33.zip` — the same source, zip -9, 49,658 bytes

## Results

| File | Compressed | bpc | Compress | Decompress | Peak memory |
|---|---:|---:|---:|---:|---:|
| enwik9 | 129,649,605 | 1.037 | 99,963 s | 108,804 s | 9,352 MB |
| enwik8 | 16,285,561 | 1.303 | 5,322 s | 5,314 s | 8,832 MB |

enwik9 + decompressor (zip) = 129,699,263 bytes. Both decompressions were verified to reproduce the original exactly (cmp and md5).
Machine: Intel Xeon @ 2.30 GHz (cloud VM), Ubuntu 24.04, single thread.

## Build

    gcc -O3 -march=x86-64-v3 -ffp-contract=off -fno-math-errno -fno-trapping-math -o v33 MERY_Y_CARLOS_V33.c -lm

Do not use -ffast-math.

## Usage

    ./v33 c enwik9 enwik9.vcm 23 5 --dic3=1 --alr=8 --run=6 --wl16=1 --tmem=3 --v33=3
    ./v33 d enwik9.vcm enwik9.out

The options are stored in the compressed file header, so decompression needs none.
