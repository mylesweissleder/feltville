// Traits for the 43 library faces, in the same order as FACES in
// lib/facesData.js (index 0 is face-01, index 42 is face-43).
//
// Recorded 2026-12-01 by looking at every face, one by one, after a
// contact sheet pass. Honest readings only: what is plainly visible
// in the portrait. Where a call was borderline, the plainer value
// won. These traits describe the library portraits so the Builder
// can match a visitor's parts picks to a real face (lib/faceMatch.js);
// they are never shown to visitors as labels.
//
// Fields:
//   skin:       "light" | "tan" | "medium" | "brown" | "deep"
//   hairColor:  "black" | "brown" | "auburn" | "red" | "blonde" |
//               "gray" | "white" | "purple" | "pink" | "blue" |
//               "covered" (hair hidden by a covering) | "none" (bald)
//   hairStyle:  "curls" | "buns" | "bun" | "bob" | "short" | "buzz" |
//               "long" | "braids" | "locs" | "afro" | "ponytail" |
//               "mohawk" | "pixie" | "waves" | "covered" | "bald"
//   facialHair: "none" | "stubble" | "mustache" | "beard" |
//               "mustache and goatee"
//   glasses:    true when glasses sit on the face
//   hat:        "none" | "knit cap" | "flat cap" | "turban" |
//               "hijab" | "bowler" | "headwrap"
//   age:        "young" | "young adult" | "adult" | "older"
//   gender:     "feminine" | "masculine" (presentation, as drawn)

export const FACE_TRAITS = [
  // face-01: black shoulder curls, gold hoops
  { skin: "brown", hairColor: "black", hairStyle: "curls", facialHair: "none", glasses: false, hat: "none", age: "adult", gender: "feminine" },
  // face-02: bald, full gray beard, round glasses
  { skin: "light", hairColor: "gray", hairStyle: "bald", facialHair: "beard", glasses: true, hat: "none", age: "older", gender: "masculine" },
  // face-03: two black buns
  { skin: "deep", hairColor: "black", hairStyle: "buns", facialHair: "none", glasses: false, hat: "none", age: "young adult", gender: "feminine" },
  // face-04: short brown sweep, freckles
  { skin: "light", hairColor: "brown", hairStyle: "short", facialHair: "none", glasses: false, hat: "none", age: "young adult", gender: "masculine" },
  // face-05: gray bun, lined face
  { skin: "light", hairColor: "gray", hairStyle: "bun", facialHair: "none", glasses: false, hat: "none", age: "older", gender: "feminine" },
  // face-06: copper curls, green eyes
  { skin: "light", hairColor: "auburn", hairStyle: "curls", facialHair: "none", glasses: false, hat: "none", age: "young adult", gender: "feminine" },
  // face-07: short black crop
  { skin: "deep", hairColor: "black", hairStyle: "short", facialHair: "none", glasses: false, hat: "none", age: "young adult", gender: "masculine" },
  // face-08: long black hair, red headband
  { skin: "tan", hairColor: "black", hairStyle: "long", facialHair: "none", glasses: false, hat: "none", age: "young adult", gender: "feminine" },
  // face-09: bald, big white mustache
  { skin: "brown", hairColor: "white", hairStyle: "bald", facialHair: "mustache", glasses: false, hat: "none", age: "older", gender: "masculine" },
  // face-10: blonde bob, blue eyes
  { skin: "light", hairColor: "blonde", hairStyle: "bob", facialHair: "none", glasses: false, hat: "none", age: "young adult", gender: "feminine" },
  // face-11: green knit cap, strawberry blond beard
  { skin: "light", hairColor: "blonde", hairStyle: "short", facialHair: "beard", glasses: false, hat: "knit cap", age: "adult", gender: "masculine" },
  // face-12: one long black side braid
  { skin: "brown", hairColor: "black", hairStyle: "braids", facialHair: "none", glasses: false, hat: "none", age: "young adult", gender: "feminine" },
  // face-13: purple pixie cut
  { skin: "light", hairColor: "purple", hairStyle: "pixie", facialHair: "none", glasses: false, hat: "none", age: "young adult", gender: "feminine" },
  // face-14: bald, big ears, clean shaven
  { skin: "deep", hairColor: "none", hairStyle: "bald", facialHair: "none", glasses: false, hat: "none", age: "adult", gender: "masculine" },
  // face-15: gray flat cap, clean shaven, lined face
  { skin: "light", hairColor: "gray", hairStyle: "short", facialHair: "none", glasses: false, hat: "flat cap", age: "older", gender: "masculine" },
  // face-16: black afro
  { skin: "deep", hairColor: "black", hairStyle: "afro", facialHair: "none", glasses: false, hat: "none", age: "young adult", gender: "feminine" },
  // face-17: pink bob, heart sunglasses perched on her head (not worn)
  { skin: "light", hairColor: "pink", hairStyle: "bob", facialHair: "none", glasses: false, hat: "none", age: "young adult", gender: "feminine" },
  // face-18: short brown curls, freckles
  { skin: "medium", hairColor: "brown", hairStyle: "curls", facialHair: "none", glasses: false, hat: "none", age: "young adult", gender: "masculine" },
  // face-19: messy short blonde hair, freckles
  { skin: "light", hairColor: "blonde", hairStyle: "short", facialHair: "none", glasses: false, hat: "none", age: "young adult", gender: "masculine" },
  // face-20: orange turban, full black beard
  { skin: "brown", hairColor: "black", hairStyle: "covered", facialHair: "beard", glasses: false, hat: "turban", age: "adult", gender: "masculine" },
  // face-21: long black hair
  { skin: "tan", hairColor: "black", hairStyle: "long", facialHair: "none", glasses: false, hat: "none", age: "young adult", gender: "feminine" },
  // face-22: bald, gray mustache, round glasses
  { skin: "light", hairColor: "gray", hairStyle: "bald", facialHair: "mustache", glasses: true, hat: "none", age: "older", gender: "masculine" },
  // face-23: auburn shoulder curls
  { skin: "light", hairColor: "auburn", hairStyle: "curls", facialHair: "none", glasses: false, hat: "none", age: "adult", gender: "feminine" },
  // face-24: long black locs
  { skin: "brown", hairColor: "black", hairStyle: "locs", facialHair: "none", glasses: false, hat: "none", age: "young adult", gender: "feminine" },
  // face-25: short gray curls
  { skin: "deep", hairColor: "gray", hairStyle: "curls", facialHair: "none", glasses: false, hat: "none", age: "older", gender: "feminine" },
  // face-26: short black waves, full black beard
  { skin: "tan", hairColor: "black", hairStyle: "waves", facialHair: "beard", glasses: false, hat: "none", age: "adult", gender: "masculine" },
  // face-27: teal hijab, hair covered
  { skin: "tan", hairColor: "covered", hairStyle: "covered", facialHair: "none", glasses: false, hat: "hijab", age: "young adult", gender: "feminine" },
  // face-28: red curls, full red beard, freckles
  { skin: "light", hairColor: "red", hairStyle: "curls", facialHair: "beard", glasses: false, hat: "none", age: "adult", gender: "masculine" },
  // face-29: black buzz cut, gold hoops
  { skin: "deep", hairColor: "black", hairStyle: "buzz", facialHair: "none", glasses: false, hat: "none", age: "young adult", gender: "feminine" },
  // face-30: short black hair, jaw stubble, flower at his ear
  { skin: "medium", hairColor: "black", hairStyle: "short", facialHair: "stubble", glasses: false, hat: "none", age: "adult", gender: "masculine" },
  // face-31: two long black braids
  { skin: "medium", hairColor: "black", hairStyle: "braids", facialHair: "none", glasses: false, hat: "none", age: "young adult", gender: "feminine" },
  // face-32: neat short black hair
  { skin: "light", hairColor: "black", hairStyle: "short", facialHair: "none", glasses: false, hat: "none", age: "young adult", gender: "masculine" },
  // face-33: black bob with bangs
  { skin: "light", hairColor: "black", hairStyle: "bob", facialHair: "none", glasses: false, hat: "none", age: "young adult", gender: "feminine" },
  // face-34: bald, long white beard
  { skin: "light", hairColor: "white", hairStyle: "bald", facialHair: "beard", glasses: false, hat: "none", age: "older", gender: "masculine" },
  // face-35: blue hair in a top bun
  { skin: "light", hairColor: "blue", hairStyle: "bun", facialHair: "none", glasses: false, hat: "none", age: "young adult", gender: "feminine" },
  // face-36: brown bowler hat, big handlebar mustache
  { skin: "light", hairColor: "brown", hairStyle: "short", facialHair: "mustache", glasses: false, hat: "bowler", age: "adult", gender: "masculine" },
  // face-37: black curls in two puffs with red bows, freckles
  { skin: "medium", hairColor: "black", hairStyle: "buns", facialHair: "none", glasses: false, hat: "none", age: "young", gender: "feminine" },
  // face-38: long blonde hair, light stubble
  { skin: "light", hairColor: "blonde", hairStyle: "long", facialHair: "stubble", glasses: false, hat: "none", age: "adult", gender: "masculine" },
  // face-39: gray bob, red glasses
  { skin: "light", hairColor: "gray", hairStyle: "bob", facialHair: "none", glasses: true, hat: "none", age: "older", gender: "feminine" },
  // face-40: teal mohawk, freckles
  { skin: "medium", hairColor: "blue", hairStyle: "mohawk", facialHair: "none", glasses: false, hat: "none", age: "young adult", gender: "masculine" },
  // face-41: red ponytail, heavy freckles, green eyes
  { skin: "light", hairColor: "red", hairStyle: "ponytail", facialHair: "none", glasses: false, hat: "none", age: "young adult", gender: "feminine" },
  // face-42: gray hair tied back long, mustache and goatee
  { skin: "light", hairColor: "gray", hairStyle: "long", facialHair: "mustache and goatee", glasses: false, hat: "none", age: "older", gender: "masculine" },
  // face-43: gold headwrap, black curls at the sides
  { skin: "deep", hairColor: "black", hairStyle: "curls", facialHair: "none", glasses: false, hat: "headwrap", age: "adult", gender: "feminine" },
];
