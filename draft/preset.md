add preset system

save/load to file, clipboard and url
think how possible save separate gui settings and gear positions and button to load only settings or gears. 
i think 
select item in list ->
	if check box
		then load whole scene
		else -> show visible 2 buttons to load separate. and select item in list do nothing before buttons.

good to have load buttons aligned to tabs buttons to be correspond to it:
[Composition] [Settings]


use js objects syntax, not json to easy and compact save and keep storage just as js file.

do not need to save particles, textures, time. need only initial state to share scene.

add button random settings. Live Settings tab only (keep gears & brushes)
add presets to significant modes.


in url i recommend save difference, but in files and clipboard - whole preset.

it was implemented in
draft/prototype/deepseek41-b3.html
but i am not sure is base64 good, can url keep all (non default) values as arg=value or better to encode. maybe if small changes then better to store param=value, and when a lot of changes - all. because changes are related to initial then some generic base preset should be saved and be stable after we will make final version of this app.


add presets, round insignificant float and skip values if engine allow.