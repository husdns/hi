"""Prompt list for every plate (short, anime-first prompts work best on the free 'sana' model)."""
import json
from pathlib import Path
MZ = "pale handsome demon man, short wavy curly black hair to the chin, glowing red eyes with slit pupils, cold smirk, black suit, white shirt, black necktie"
JW = "young man, messy spiky black hair, glowing light blue eyes, long open black coat over grey t-shirt, black pants, black daggers, dark blue shadow smoke aura"
CASTLE = "dark japanese wooden fortress interior, paper lanterns, shoji doors"
WB = "full body, simple white background"
P = [
 ("bg_castle_hall", f"anime background, endless {CASTLE}, impossible stacked corridors and upside-down stairs, red mist, no people"),
 ("muzan_closeup", f"anime, close-up face portrait of {MZ}, cold arrogant look, mouth closed, {CASTLE}, orange lantern light"),
 ("jinwoo_portal", f"anime, {JW}, walking out of a swirling black purple portal, {CASTLE}, low angle"),
 ("bg_castle_vertigo", f"anime background, looking down a vertical shaft of {CASTLE}, stacked balconies into darkness, red mist, no people"),
 ("bg_castle_ruined", f"anime background, destroyed {CASTLE}, broken pillars, burning debris, smoke, embers, purple light, no people"),
 ("muzan_full", f"anime, {MZ}, standing, menacing, {WB}"),
 ("muzan_attack", f"anime, {MZ}, attacking, arms turned into long red flesh whips, dynamic pose, {WB}"),
 ("muzan_demon", f"anime, demon form, pale man with wavy curly black hair, black suit, red slit eyes, red veins, many red flesh tentacles from his back, roaring, {WB}"),
 ("jinwoo_full", f"anime, {JW}, standing calm, {WB}"),
 ("jinwoo_slash", f"anime, {JW}, jumping slash with dagger, purple light trail, dynamic action pose, {WB}"),
 ("jinwoo_dash", f"anime, {JW}, dashing forward at high speed, leaning, coat flowing, {WB}"),
 ("jinwoo_summon", f"anime, {JW}, raising one arm, commanding, black smoke swirling, {WB}"),
 ("muzan_eyes", "anime, extreme close-up of glowing red eyes with vertical slit pupils, pale face, black hair, intense glare"),
 ("jinwoo_eyes", "anime, extreme close-up of glowing light blue eyes, messy black hair, cold stare, blue light"),
 ("jinwoo_closeup", f"anime, close-up face portrait of {JW}, cold calm look, mouth closed, blue rim light, dark background"),
 ("shadow_army", f"anime, army of shadow soldiers made of black smoke with glowing blue eyes, armored knights, rising from black shadow pool, {CASTLE}"),
 ("clash", f"anime, two warriors clashing in mid-air, red and purple energy explosion, {CASTLE} shattering"),
 ("ending_jinwoo", f"anime, {JW}, standing in smoke and rubble, kneeling shadow soldiers behind, embers"),
 ("ending_muzan", f"anime, half face of {MZ} in darkness, one glowing red slit eye, red light"),
]
Path(__file__).with_name("all_images.json").write_text(json.dumps([{"name": n, "prompt": p} for n, p in P], ensure_ascii=False, indent=1))
print(len(P))
