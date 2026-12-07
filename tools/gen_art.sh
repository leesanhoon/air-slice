#!/bin/bash
# Generate fruit sheets via Gemini web (shared lock with video jobs)
cd ~/projects/air-slice/design/raw
STYLE="cute casual mobile game art, glossy cartoon style, thick soft shading, vibrant saturated colors, subtle dark outline, each object centered in its own quadrant, flat pure white background, no shadows on the ground, no text, no borders, no grid lines"
gen(){ [ -f "$1.png" ] || (cd ~/douyin-vi && . .venv/bin/activate && python gen_image.py "$2" ~/projects/air-slice/design/raw/$1.png) ; }
gen sheet1 "A 2x2 sprite sheet. Top-left: a whole watermelon (round, striped green). Top-right: the same watermelon cut in half, showing the juicy red flesh with black seeds, cross-section facing the viewer. Bottom-left: a whole orange. Bottom-right: the orange cut in half showing juicy segments cross-section facing viewer. $STYLE"
gen sheet2 "A 2x2 sprite sheet. Top-left: a whole shiny red apple with a leaf. Top-right: the red apple cut in half vertically showing white flesh, seeds and core, cut face toward the viewer. Bottom-left: a whole kiwi fruit (brown fuzzy). Bottom-right: the kiwi cut in half showing bright green flesh with black seeds, cut face toward viewer. $STYLE"
gen sheet3 "A 2x2 sprite sheet. Top-left: a whole pineapple with green crown. Top-right: the pineapple cut in half lengthwise showing yellow flesh, cut face toward viewer. Bottom-left: a whole ripe mango (yellow-orange-red). Bottom-right: the mango cut in half showing orange flesh, cut face toward viewer. $STYLE"
gen sheet4 "A 2x2 sprite sheet. Top-left: a whole dragon fruit (pink with green-tipped scales). Top-right: the dragon fruit cut in half showing white flesh with tiny black seeds, cut face toward viewer. Bottom-left: a round black cartoon bomb with a lit fuse and spark, red warning stripe. Bottom-right: a golden glowing star fruit (carambola) whole, shiny gold. $STYLE"
ls -la
