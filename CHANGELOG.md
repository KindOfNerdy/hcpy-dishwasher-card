# Changelog

## 0.1.9
- The card only changes what is different instead of redrawing everything: no lost taps, the keyboard keeps its place, the progress bar glides
- A drop-down that is open or closed without a choice no longer stops the rest of the card
- "Really cancel?" is gone when you come back to the view; before, one tap could then cancel the program
- Delayed start: a time set elsewhere shows as it is (e.g. 45 min), and a time picked just before leaving the view is sent
- An unknown program shows as "–", so every program can be picked
- An error message goes away with the next action
- Row: a tap on the button that is waiting no longer opens the details

## 0.1.8
- "Start when nobody is home" blueprint: an armed start survives a restart of Home Assistant (re-import the blueprint to get it)
- Same blueprint: starting the dishwasher by hand switches the helper off, so it does not start again later

## 0.1.7
- The icon of the starter chip and entity ids are escaped before they go into the card's HTML

## 0.1.5
- Care: machine care and filter show "due" / "check" like the hints, in the warning color
- The card updates again right after something is picked in a drop-down
- Messages such as "did not take it" show right below the state, next to the controls, so they are seen on small screens

## 0.1.4
- Options can also be chosen while the dishwasher is off
- `hide`: also `program` (program and delayed start) and `controls` (display only)
- Care fold: salt, rinse aid, machine care and filter at a glance, programs started, preselect machine care when due
- Settings fold: rinse aid dosage, water hardness, turbidity sensor, water connection, program when switched on
- Preselection when switched on: set in the card (`preselect_entity`), applied by a second blueprint
- "Start when nobody is home" blueprint: the helper stays on until the start is done, so the preselection does not interfere

## 0.1.3
- Program and delayed start can also be chosen while the dishwasher is off; a note if it does not take the program
- The open door is only shown while the dishwasher is on
- The delayed start is set on the dishwasher right away, so a start from an automation or another device uses it too
- Blueprint: start the dishwasher when nobody is home, with the settings on the dishwasher

## 0.1.2
- Switch-off button next to the start button while no program runs
- Delayed start: minus and plus with a picker in the middle
- The chosen program also shows while the dishwasher is off
- `starter_icon`: own icon for the extra switch
- Durations no longer break over two lines; the delayed start has a label like the program drop-down

## 0.1.1
- Start a program from the card: program drop-down, delayed start and a start button while the dishwasher is ready
- Switch-on button while the dishwasher is off; a hint when the door is open or remote start is not allowed
- `start_options`: options switched on before every start and after choosing another program
- `starter_name`: the extra switch shows its entity name and icon, or the name set here
- How long the chosen program takes, shown while the dishwasher is ready
- An icon for each program phase
- A note when the dishwasher does not take an option (not every program allows every option)
- Row: icon grey at rest and without background, smaller state line, rounded-square button like the tiles around it; errors in the theme's error color

## 0.1.0
- First version
