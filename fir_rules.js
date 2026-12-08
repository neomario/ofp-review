/* FIR entry and contingency rules per State, curated from the Jeppesen e-AWM (ATC chapter: State Rules and Procedures;
   Emergency chapter: ICAO Differences or State Special Procedures; regional ATS contingency plans).
   Generated from rules_src.py - the same data is in FirRules.swift. Each region keeps the Jeppesen issue it was read from;
   the report warns when the library holds a different issue. */
export const FIR_RULES = {
 "regions": {
  "eeasia": {
   "name": "EASTERN EUROPE / ASIA",
   "issue": "Issue 26 NOV 26",
   "read": "08 DEC 26"
  }
 },
 "icao": {
  "entry": "ICAO STD - normal transfer of control and position report at the boundary.",
  "enroute": "ICAO STD.",
  "contingency": "ICAO STD (Doc 4444 15.2): turn at least 30 deg off track, establish a 5 NM parallel offset, then climb/descend; lights on, broadcast on 121.5 MHz, squawk 7700 as required.",
  "commfail": "ICAO STD - squawk 7600; keep last assigned speed and level 7 min (surveillance) / 20 min (procedural), then per current flight plan."
 },
 "states": {
  "GEORGIA": {
   "icao": true,
   "notes": [
    "Altimetry (TMAs): Tbilisi TA 11000 ft / TL FL130; Kutaisi, Batumi TA 7000 ft / TL FL90."
   ],
   "region": "eeasia",
   "calls": [],
   "entry": [],
   "enroute": [],
   "contingency": [],
   "commfail": [],
   "ats": [],
   "offset": null,
   "pages": {
    "rules": "855-858",
    "emerg": "1285-1286"
   }
  },
  "AZERBAIJAN": {
   "icao": true,
   "region": "eeasia",
   "calls": [],
   "entry": [],
   "enroute": [],
   "contingency": [],
   "commfail": [],
   "ats": [],
   "notes": [],
   "offset": null,
   "pages": {
    "rules": "816-820",
    "emerg": null
   }
  },
  "ARMENIA": {
   "icao": true,
   "enroute": [
    "SSR transponder mandatory in Yerevan FIR (below FL115 excepted); RNAV5 en route."
   ],
   "region": "eeasia",
   "calls": [],
   "entry": [],
   "contingency": [],
   "commfail": [],
   "ats": [],
   "notes": [],
   "offset": null,
   "pages": {
    "rules": "811-815",
    "emerg": "1272"
   }
  },
  "KOREA, DEMOCRATIC": {
   "icao": true,
   "region": "eeasia",
   "calls": [],
   "entry": [],
   "enroute": [],
   "contingency": [],
   "commfail": [],
   "ats": [],
   "notes": [],
   "offset": null,
   "pages": {
    "rules": "1057-1061",
    "emerg": null
   }
  },
  "MACAO": {
   "icao": true,
   "region": "eeasia",
   "calls": [],
   "entry": [],
   "enroute": [],
   "contingency": [],
   "commfail": [],
   "ats": [],
   "notes": [],
   "offset": null,
   "pages": {
    "rules": "1062-1066",
    "emerg": "1339"
   }
  },
  "LATVIA": {
   "icao": true,
   "region": "eeasia",
   "calls": [],
   "entry": [],
   "enroute": [],
   "contingency": [],
   "commfail": [],
   "ats": [],
   "notes": [],
   "offset": null,
   "pages": {
    "rules": "882-891",
    "emerg": "1291"
   }
  },
  "ESTONIA": {
   "icao": true,
   "region": "eeasia",
   "calls": [],
   "entry": [],
   "enroute": [],
   "contingency": [],
   "commfail": [],
   "ats": [],
   "notes": [],
   "offset": null,
   "pages": {
    "rules": "846-854",
    "emerg": "1283-1284"
   }
  },
  "MOLDOVA": {
   "icao": true,
   "region": "eeasia",
   "calls": [],
   "entry": [],
   "enroute": [],
   "contingency": [],
   "commfail": [],
   "ats": [],
   "notes": [],
   "offset": null,
   "pages": {
    "rules": "902-908",
    "emerg": "1293"
   }
  },
  "TURKMENISTAN": {
   "icao": true,
   "calls": [
    {
     "kind": "call",
     "nm": 108,
     "nm2": 81,
     "frm": [
      "IRAN",
      "AFGHANISTAN"
     ],
     "txt": "Coming from Iran / Afghanistan: establish contact with Turkmenistan ATC 108-81 NM (200-150 km) before the FIR boundary.",
     "at": "entry"
    },
    {
     "kind": "call",
     "min": 10,
     "frm": [
      "AFGHANISTAN"
     ],
     "fir": "UTAV",
     "txt": "Kabul FIR -> Turkmenabat FIR (LEMOD / RANAH): Turkmenabat Control 134.5 MHz (backup 128.5) at least 10 min before entry.",
     "at": "entry"
    }
   ],
   "entry": [
    "From Azerbaijan, Kazakhstan or Uzbekistan no early call is needed unless ATC instructs.",
    "Report every compulsory reporting point. On leaving: report the point and level, obtain clearance to terminate communication.",
    "Turkmenabat -> Kabul: service to the FIR boundary, 15 min longitudinal spacing on one route and level."
   ],
   "enroute": [
    "SLOP at or above FL200: RIGHT of centreline up to 2 NM (inform ATC); more than 2 NM only by ATC; LEFT offset prohibited except for safety.",
    "SSR Mode A and C mandatory."
   ],
   "contingency": [
    "Hazard at the assigned level (WX, equipment): keep level, turn RIGHT 30 deg off the airway and report; at 10.8 NM (20 km) from centreline take up the former course and change level.",
    "Emergency descent: start immediately after turning away. Re-join the airway only with ATC clearance."
   ],
   "offset": {
    "deg": 30,
    "side": "R",
    "nm": 10.8
   },
   "commfail": [
    "Squawk 7600, keep transmitting position reports blind. Failure at cruise: continue to destination / en-route alternate at the assigned level, or return at the next lower level.",
    "No-radio levels FL140 / FL150 or FL240 / FL250 according to direction."
   ],
   "region": "eeasia",
   "ats": [],
   "notes": [],
   "pages": {
    "rules": "961-969",
    "emerg": "1317-1319"
   }
  },
  "KAZAKHSTAN": {
   "icao": true,
   "calls": [
    {
     "kind": "level",
     "nm": 16.2,
     "txt": "Where adjacent separation systems differ: be established at the Kazakhstan-assigned level 16.2 NM (30 km) before the border.",
     "at": "entry"
    }
   ],
   "entry": [
    "Cross the State border only through designated transit corridors (ATS route crossing points).",
    "Crossing permission via the adjacent ATC after coordination, or request it direct (callsign, FL, estimated border time). Report the actual crossing time and FL.",
    "No crossing without radio contact; an aircraft not reporting and not identified may be intercepted."
   ],
   "contingency": [
    "Level change for safety (WX, failures): turn RIGHT 30 deg off the centreline, after 10 NM resume the previous heading while changing level, report the manoeuvre to ATC."
   ],
   "offset": {
    "deg": 30,
    "side": "R",
    "nm": 10
   },
   "commfail": [
    "Continue per flight plan; try ACC / APP / other aircraft; monitor ACC, APP and NDB / VOR voice. Procedural airspace: last level and speed 20 min, then per flight plan.",
    "Crossing the border without radio is prohibited unless the failure occurred under Kazakh control."
   ],
   "ats": [
    "ATS disruption (p.1245-1248): contingency routes by NOTAM; keep the last assigned FL, speed and SSR code (A2000 if none); 10 min spacing at the same FL; contact the next ACC at least 10 min before the exit point; level change only for emergency / WX / TCAS - broadcast, turn RIGHT 30 deg, after 10 NM back to course while changing level."
   ],
   "region": "eeasia",
   "enroute": [],
   "notes": [],
   "pages": {
    "rules": "868-875",
    "emerg": "1287-1289"
   }
  },
  "UZBEKISTAN": {
   "icao": true,
   "calls": [
    {
     "kind": "call",
     "min": 10,
     "txt": "At least 10 min before the border: report callsign, SSR code, estimated time and FL over the State border to Uzbek ATS.",
     "at": "entry"
    }
   ],
   "entry": [
    "Cross only at the published border points per the filed flight plan. Crossing without permission or without radio is prohibited (failure in flight excepted)."
   ],
   "enroute": [
    "SLOP at or above FL200: RIGHT 1 or 2 NM (inform ATC); more than 2 NM only by ATC; LEFT prohibited except for safety."
   ],
   "contingency": [
    "Level change for safety: keep level, turn RIGHT 30 deg; at not less than 10.8 NM (20 km) from centreline resume heading and change level. Emergency descent immediately after starting the turn. Re-join with ATC clearance."
   ],
   "offset": {
    "deg": 30,
    "side": "R",
    "nm": 10.8
   },
   "commfail": [
    "No-radio levels FL140 (4250 m), FL150 (4550 m), FL240 (7300 m), FL250 (7600 m). Land not later than 30 min after ETA."
   ],
   "ats": [
    "ATS disruption (p.1257-1262): try the sector frequency, 129.0 MHz or 121.5 MHz and the next unit; no contact for 5 min -> TIBA; keep assigned FL / speed / Mach 7 min, then the flight plan; contact the next unit at least 10 min before leaving."
   ],
   "region": "eeasia",
   "notes": [],
   "pages": {
    "rules": "979-986",
    "emerg": "1322-1323"
   }
  },
  "KYRGYZSTAN": {
   "icao": true,
   "calls": [
    {
     "kind": "call",
     "min": 10,
     "txt": "At least 10 min before the Kyrgyz border: request crossing permission from the controlling ATS - callsign, position, FL, estimated crossing time (not required when the adjacent unit has coordinated directly).",
     "at": "entry"
    }
   ],
   "entry": [
    "Cross only along designated border corridors; report the actual crossing time and FL. Entry without radio prohibited (failure in flight excepted)."
   ],
   "enroute": [
    "Units: distances km, speeds km/h and m/s, heights ft / m - confirm level assignments."
   ],
   "commfail": [
    "IMC: ICAO. VMC: continue VMC, land at the nearest suitable aerodrome."
   ],
   "ats": [
    "ATS disruption (p.1248-1251): contingency routes CR-1..; continuous watch, blind position reports including level changes; nav lights on. Bishkek ACC 132.2 / 122.2 / 134.9, Osh ACC 133.4 / 122.2, HF 6540 kHz (day)."
   ],
   "region": "eeasia",
   "contingency": [],
   "notes": [],
   "offset": null,
   "pages": {
    "rules": "876-881",
    "emerg": "1290"
   }
  },
  "TAJIKISTAN": {
   "icao": true,
   "enroute": [
    "Units: km, km/h, m/s; heights in metres - confirm level assignments."
   ],
   "commfail": [
    "Airport-specific radio failure procedures only (p.1310-1312); en route ICAO."
   ],
   "ats": [
    "ATS disruption (p.1255-1257): report the Dushanbe FIR exit time at first contact; contact the next ACC not later than 10 min before the boundary; if a level change is unavoidable climb / descend well to the RIGHT of the contingency route."
   ],
   "region": "eeasia",
   "calls": [],
   "entry": [],
   "contingency": [],
   "notes": [],
   "offset": null,
   "pages": {
    "rules": "957-960",
    "emerg": "1310-1316"
   }
  },
  "RUSSIA": {
   "icao": true,
   "entry": [
    "Cross the State border only through the air corridors (ATS route / border intersections) with the airspace-use permission; elsewhere only with Government permission (emergencies excepted)."
   ],
   "enroute": [
    "SLOP only in St Petersburg / Magadan FIR oceanic sectors on listed routes: RIGHT up to 2 NM, no report required."
   ],
   "contingency": [
    "In-flight contingency: keep level, turn (as a rule RIGHT) 30 deg off the airway and report; at 16.2 NM (30 km) from centreline take up the previous course and change level.",
    "Emergency descent from the start of the turn. Return to the airway only with ATS clearance."
   ],
   "offset": {
    "deg": 30,
    "side": "R",
    "nm": 16.2
   },
   "commfail": [
    "Squawk 7600, blind reports on all available means. Failure at cruise: destination / en-route alternate at the assigned level, return at the nearest lower level."
   ],
   "region": "eeasia",
   "calls": [],
   "ats": [],
   "notes": [],
   "pages": {
    "rules": "923-943",
    "emerg": "1300-1308"
   }
  },
  "CHINA, P.R. OF": {
   "icao": true,
   "calls": [
    {
     "kind": "call",
     "min": 20,
     "min2": 15,
     "at": "both",
     "txt": "15-20 min before entering or leaving China: report to ATC and obtain clearance to cross the FIR boundary - no clearance, no entry / exit."
    },
    {
     "kind": "call",
     "min": 5,
     "fir": "ZJSA",
     "txt": "Sanya FIR: two-way contact with Sanya ACC within 5 min before the designated reporting point.",
     "at": "entry"
    }
   ],
   "entry": [
    "Before crossing control-area boundaries give the next unit the crossing time, level and flight conditions; position reports to the units left and entered.",
    "Monitor 121.5 MHz continuously within China."
   ],
   "enroute": [
    "Metric RVSM 8900 m (FL291) - 12500 m (FL411): fly metric levels; check the feet equivalents (Jeppesen RVSM table).",
    "Lateral offsets only as ATC implements them (M503, A591 and similar special offsets)."
   ],
   "contingency": [
    "RVSM rapid descent without ATC contact: turn 30 deg RIGHT, track out to 5 NM (10 km) right of centreline, track parallel, then change level; broadcast on 121.5 MHz.",
    "Narrow-spaced parallel routes B215, G212, W45, W276, W277, W287: turn RIGHT 30 deg, establish a 5 NM offset, then descend; return to the route by ATC."
   ],
   "offset": {
    "deg": 30,
    "side": "R",
    "nm": 5
   },
   "commfail": [
    "ICAO. Western China emergency forced-landing aerodromes: ZLJQ, ZLYS, ZWKC, ZWTL (inform ATC and the operator)."
   ],
   "region": "eeasia",
   "ats": [],
   "notes": [],
   "pages": {
    "rules": "988-1032",
    "emerg": "1327-1335"
   }
  },
  "HONG KONG": {
   "icao": true,
   "calls": [
    {
     "kind": "call",
     "nm": 10,
     "pts": {
      "ELATO": "121.3",
      "SIKOU": "127.1",
      "NOMAN": "132.15",
      "DOTMI": "121.3",
      "SABNO": "128.75",
      "TAMOT": "127.1",
      "KAPLI": "132.15",
      "LELIM": "121.3",
      "DOSUT": "122.95",
      "ASOBA": "122.95",
      "IKELA": "125.325",
      "SIERA": "127.55 (3 MIN)"
     },
     "txt": "Contact Hong Kong Radar at least 10 NM before the FIR entry point (SIERA, MCU, ROMEO: 3 min before).",
     "at": "entry"
    }
   ],
   "entry": [
    "Initial call before entering the FIR: include the speed assigned by the previous unit and the track if different from the flight plan."
   ],
   "enroute": [
    "SLOP not implemented in Hong Kong FIR."
   ],
   "region": "eeasia",
   "contingency": [],
   "commfail": [],
   "ats": [],
   "notes": [],
   "offset": null,
   "pages": {
    "rules": "1033-1056",
    "emerg": "1336-1338"
   }
  },
  "MONGOLIA": {
   "icao": true,
   "enroute": [
    "Metric RVSM: levels in metres (flight plan S + 4 figures).",
    "SLOP: RIGHT 2 NM in remote continental airspace, no report required.",
    "ADS-B carriage mandatory FL289 - FL479."
   ],
   "ats": [
    "ATS disruption (p.1251-1255): contingency routes CRUB-1..5; keep the FL and Mach assigned before entering Ulaanbaatar FIR; VHF / HF 5680 kHz, position reports in English."
   ],
   "region": "eeasia",
   "calls": [],
   "entry": [],
   "contingency": [],
   "commfail": [],
   "notes": [],
   "offset": null,
   "pages": {
    "rules": "1067-1073",
    "emerg": "1294-1295"
   }
  },
  "UKRAINE": {
   "icao": true,
   "entry": [
    "Cross the State border only within the specified ATS routes."
   ],
   "contingency": [
    "Emergency level change: turn RIGHT 30 deg, proceed offset 10.8 NM (20 km) right of the centreline while changing level; report to ATC."
   ],
   "offset": {
    "deg": 30,
    "side": "R",
    "nm": 10.8
   },
   "region": "eeasia",
   "calls": [],
   "enroute": [],
   "commfail": [],
   "ats": [],
   "notes": [],
   "pages": {
    "rules": "970-978",
    "emerg": "1320-1321"
   }
  },
  "BULGARIA": {
   "icao": true,
   "calls": [
    {
     "kind": "cpdlc",
     "min": 2,
     "txt": "CPDLC: manual logon at least 2 min before Sofia ACC (unless transferred from an upstream CPDLC unit).",
     "at": "entry"
    }
   ],
   "region": "eeasia",
   "entry": [],
   "enroute": [],
   "contingency": [],
   "commfail": [],
   "ats": [],
   "notes": [],
   "offset": null,
   "pages": {
    "rules": "827-834",
    "emerg": "1280"
   }
  },
  "ROMANIA": {
   "icao": true,
   "calls": [
    {
     "kind": "cpdlc",
     "min": 10,
     "txt": "CPDLC logon 10 min before Bucharest FIR.",
     "at": "entry"
    }
   ],
   "region": "eeasia",
   "entry": [],
   "enroute": [],
   "contingency": [],
   "commfail": [],
   "ats": [],
   "notes": [],
   "offset": null,
   "pages": {
    "rules": "916-922",
    "emerg": "1299"
   }
  },
  "HUNGARY": {
   "icao": true,
   "calls": [
    {
     "kind": "cpdlc",
     "min": 15,
     "txt": "CPDLC logon 15 min before Budapest FIR.",
     "at": "entry"
    }
   ],
   "enroute": [
    "Free Route Airspace (see Jeppesen FRA - Europe)."
   ],
   "region": "eeasia",
   "entry": [],
   "contingency": [],
   "commfail": [],
   "ats": [],
   "notes": [],
   "offset": null,
   "pages": {
    "rules": "859-867",
    "emerg": null
   }
  },
  "SLOVAKIA": {
   "icao": true,
   "calls": [
    {
     "kind": "cpdlc",
     "min": 15,
     "txt": "CPDLC logon 15 min before Bratislava FIR.",
     "at": "entry"
    }
   ],
   "region": "eeasia",
   "entry": [],
   "enroute": [],
   "contingency": [],
   "commfail": [],
   "ats": [],
   "notes": [],
   "offset": null,
   "pages": {
    "rules": "944-956",
    "emerg": "1309"
   }
  },
  "POLAND": {
   "icao": true,
   "calls": [
    {
     "kind": "cpdlc",
     "min": 15,
     "txt": "CPDLC logon 15 min before Warsaw FIR.",
     "at": "entry"
    }
   ],
   "region": "eeasia",
   "entry": [],
   "enroute": [],
   "contingency": [],
   "commfail": [],
   "ats": [],
   "notes": [],
   "offset": null,
   "pages": {
    "rules": "909-915",
    "emerg": "1296-1298"
   }
  },
  "CZECH": {
   "icao": true,
   "calls": [
    {
     "kind": "cpdlc",
     "min": 15,
     "txt": "CPDLC logon 15 min before Prague FIR; no free-text messages to ACC Prague.",
     "at": "entry"
    }
   ],
   "region": "eeasia",
   "entry": [],
   "enroute": [],
   "contingency": [],
   "commfail": [],
   "ats": [],
   "notes": [],
   "offset": null,
   "pages": {
    "rules": "835-845",
    "emerg": "1281-1282"
   }
  },
  "LITHUANIA": {
   "icao": true,
   "calls": [
    {
     "kind": "cpdlc",
     "min": 15,
     "min2": 10,
     "txt": "CPDLC logon 10-15 min before Vilnius FIR.",
     "at": "entry"
    }
   ],
   "region": "eeasia",
   "entry": [],
   "enroute": [],
   "contingency": [],
   "commfail": [],
   "ats": [],
   "notes": [],
   "offset": null,
   "pages": {
    "rules": "892-901",
    "emerg": "1292"
   }
  },
  "BELARUS": {
   "icao": true,
   "commfail": [
    "En route ICAO; airport-specific procedures (Brest, Homiel ...) p.1273-1279."
   ],
   "region": "eeasia",
   "calls": [],
   "entry": [],
   "enroute": [],
   "contingency": [],
   "ats": [],
   "notes": [],
   "offset": null,
   "pages": {
    "rules": "821-826",
    "emerg": "1273-1279"
   }
  }
 }
};
