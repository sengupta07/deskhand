Deskhand: your phone as a private remote for this computer.

Set up:         extract the whole zip, double-click "Set up", choose Yes when Windows asks, then scan the code with your phone.
                Windows may say it protected your PC, because this is not from a store: More info, then Run anyway.
                It copies itself to your user folder. Running it again updates it and keeps your phone paired.
Private:        one phone only. Nothing else on the network gets an answer. Pairing is closed while a phone is paired.
Encrypted:      this computer makes its own certificate, good for its own name and address only. The key that signed it is destroyed.
                It lasts about two years. New one: node make-cert.mjs --new, restart, then pair again.
New phone:      open Deskhand from the Start menu, enter your 4-digit PIN, and scan the code. It replaces the old phone.
                Lost the phone or forgot the PIN? Remove the phone on that page, then pair again.
Away from home: optional. Set up offers to install Tailscale and sign in, or do it later on the Deskhand page. Your phone needs
                Tailscale too, with the same account. The page shows a tick for each step, then choose Turn on.
                Nothing is opened to the internet. Only your paired phone gets through, and it shows nothing before your PIN.
                Five wrong PINs from away turn it off, until you turn it on again at the computer.
                The computer must be on and awake. If you turn it off or let it sleep while away, you can't wake it.
Record:         opens first, always on the plain record button. Tap to start, hold to stop.
                Picture: the scene, the screen being recorded, and the camera. Sound: the microphone and computer sound.
                While the computer is locked, OBS records the screen as black. The remote says so when that happens.
                A red dot on Picture or Sound means something there needs a look.
                Extras: instant replay (saves the last seconds, even when not recording), and stopping by itself.
                Close OBS closes it completely. Record opens it again.
                Mark moment appears while recording. Marks are chapters in the video, or a text file beside it.
Media:          what is playing, volume, which speaker the sound comes from, and the volume of each app.
Control (PIN):  touchpad and keyboard; the computer's screen, live, where a tap is a click; slides; and Open:
                routines, the open windows (bring one forward or move it to another monitor), apps and websites.
Share (PIN):    text and files both ways. Files you send land in Downloads\From phone. A device can see
                Downloads, Desktop, Documents, Pictures and Videos, nothing else. Screenshot saves a picture of the computer's screen to the device.
Computer:       battery, processor, graphics, memory and storage; the busiest apps, with Close (PIN); and power.
                Dark screens: black with the backlight down, until the mouse or keyboard is touched. Brightness: each monitor on its own.
                Turn off: saves a recording first, then hibernates, so your open apps are kept.
The PIN:        four digits, chosen on your device the first time. It asks again after 10 minutes without use, and every time you open it away from home.
                Choose it before you leave home. Without one, nothing opens away from home.
Refresh:        pull down on any page.
Won't work:     it can't wake or start the computer. Windows blocks the touchpad and keyboard on the lock screen
                and in apps running as administrator.
Starts itself:  Windows task "Deskhand", at login. Log: data\helper.log
Remove it:      double-click "Remove Deskhand".
