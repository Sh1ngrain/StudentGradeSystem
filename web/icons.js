const paths = {
grid:'M3 4a1 1 0 011-1h5a1 1 0 011 1v5a1 1 0 01-1 1H4a1 1 0 01-1-1z M14 4a1 1 0 011-1h5a1 1 0 011 1v5a1 1 0 01-1 1h-5a1 1 0 01-1-1z M3 15a1 1 0 011-1h5a1 1 0 011 1v5a1 1 0 01-1 1H4a1 1 0 01-1-1z M14 15a1 1 0 011-1h5a1 1 0 011 1v5a1 1 0 01-1 1h-5a1 1 0 01-1-1z',
users:'M15 21v-2a5 5 0 00-5-5H7a5 5 0 00-5 5v2M8.5 3a4 4 0 110 8 4 4 0 010-8 M16 3.5a4 4 0 010 7.5M18 14.5a5 5 0 014 5V21',
user:'M20 21v-1a6 6 0 00-6-6h-4a6 6 0 00-6 6v1M12 3a4 4 0 110 8 4 4 0 010-8',
book:'M12 6C9 4 6 4 2 4v15c4 0 7 0 10 2 3-2 6-2 10-2V4c-4 0-7 0-10 2v15',
edit:'M13 4H5a2 2 0 00-2 2v13a2 2 0 002 2h13a2 2 0 002-2v-8M17 4l3 3M9 15l.7-3.7L18 3a2.1 2.1 0 013 3l-8.3 8.3z',
rank:'M8 21H3V10h6M15 13h6v8h-6M9 21V4h6v17z',
chart:'M3 3v18h18M7 15l5-6 4 3 5-7M17 5h4v4',
warn:'M12 9v4m0 3v.1M10.3 4a2 2 0 013.4 0l8 14a2 2 0 01-1.7 3H4a2 2 0 01-1.7-3z',
db:'M3 6a9 3.5 0 1018 0 9 3.5 0 10-18 0M3 6v12a9 3.5 0 0018 0V6M3 12a9 3.5 0 0018 0',
menu:'M4 3.5h16a1 1 0 011 1v15a1 1 0 01-1 1H4a1 1 0 01-1-1v-15a1 1 0 011-1zM9 4v16',
down:'M6 9l6 6 6-6',right:'M9 6l6 6-6 6',left:'M15 6l-6 6 6 6',arrow:'M4 12h16m-6-6 6 6-6 6',
search:'M18 10.5a7.5 7.5 0 11-15 0 7.5 7.5 0 1115 0M16 16l5 5',
bell:'M18 9a6 6 0 00-12 0c0 7-3 6-3 9h18c0-3-3-2-3-9M10 21q2 1.5 4 0',
calendar:'M6 5h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3V8q0-3 3-3M7 3v4m10-4v4M3 10h18M8 14h1m5 0h1m-7 3h1',
export:'M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
upload:'M12 15V3M7 8l5-5 5 5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
plus:'M12 5v14M5 12h14',x:'M6 6l12 12M18 6 6 18',
pass:'M21.5 12a9.5 9.5 0 11-19 0 9.5 9.5 0 1119 0M8 12l3 3 5-6',
award:'M19 9a7 7 0 11-14 0 7 7 0 1114 0M8 15l-1 7 5-3 5 3-1-7M10 9l1.5 1.5L14 8',
bars:'M4 20V10h3v10zM10.5 20V4h3v16zM17 20V7h3v13z',
switch:'M4 8h16l-4-4M20 16H4l4 4',undo:'M8 4L3 9l5 5M4 9h10a7 7 0 017 7v3',
print:'M6 9V3h12v6M6 17H3V9h18v8h-3M6 14h12v7H6zM17 11.5h1',
trash:'M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7',
quit:'M12 2v9m-5-6a9 9 0 1010 0', help:'M21 12a9 9 0 11-18 0 9 9 0 1118 0M9 9a3 3 0 116 0c0 2-3 2-3 5m0 3v.1',
school:'M2 9l10-6 10 6H2zM5 12v6m5-6v6m4-6v6m5-6v6M2 21h20',
save:'M3 3h14l4 4v14H3zM7 3v6h9V3M7 21v-8h10v8',
sort:'M8 20V4L4 8m12-4v16l4-4'
}
function icon(name,size=18){
    return name ? '<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" width="'+size+'" height="'+size+'" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[name]+'"/></svg>' : ''
}
