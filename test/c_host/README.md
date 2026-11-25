# Host-side check of the watch C logic (no Pebble SDK needed)

Uses a stub `pebble.h` to exercise the logic in `src/c/pebble_train_next_watch.c` on a PC
(left/right cells, LAST/END, "after next", 99+, refresh throttling, language, clock font tiers, layout fitting).
It does **not** replace a real SDK build. Text widths are stubbed, so check the real look on a watch/emulator.

    cd test/c_host
    gcc -std=gnu11 -w -I. harness.c -o harness && ./harness                          # emery (200x228)
    gcc -std=gnu11 -w -I. -DPBL_DISPLAY_WIDTH=144 harness.c -o harness_s && ./harness_s   # 144x168

---

C 側の判定ロジックを `pebble.h` のダミーで PC 上で確認する検証です（実機 SDK でのビルド確認の代わりにはなりません）。
