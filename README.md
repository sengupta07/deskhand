# Deskhand

Use your phone as a private remote for your Windows laptop, over your own Wi-Fi. Nothing to install on the phone, and no account.

**[Download Deskhand.zip](https://github.com/sengupta07/deskhand/releases/latest/download/Deskhand.zip)**

Use this link, not the green Code button. That one only has the source code.

<p><img src="docs/record.png" width="260" alt="The record button"> <img src="docs/power.png" width="260" alt="Power options for the laptop"></p>

## Set it up

1. Right-click the zip and choose **Extract All**.
2. In the new folder, double-click **Set up**. If Windows says it protected your PC, choose **More info**, then **Run anyway**. It says that because Deskhand isn't signed by a registered company.
3. Choose **Yes** when Windows asks for permission. This lets your phone reach the laptop.
4. Scan the code on the screen with your phone, and follow the steps there. You install a small certificate once, so that everything between the two is encrypted.
5. Choose a 4-digit PIN on the phone the first time it asks.

You need both devices on the same Wi-Fi. Deskhand is tested on Windows 11 with an Android phone; the iPhone steps are there but not tested yet. If OBS Studio is missing, setup offers to install it. Only recording needs it.

### Away from home (optional)

To use it over mobile data too, say yes when setup offers Tailscale. It's a free app that makes a private tunnel between your phone and your laptop, so nothing is opened to the internet.

1. Setup installs it on the laptop and opens the sign-in page. Use your own account.
2. The steps on your phone include a link to the Tailscale app. Sign in with the same account. Stay on your Wi-Fi until the phone is paired.

You can also add it later: open **Deskhand** from the Start menu. The page shows a tick for each step that is done, and a button for the next one.

## What it does

- **Record:** start and stop OBS, switch scene, screen, camera and microphone, and save instant replays.
- **Media:** play, pause, volume, and which speaker is used.
- **Control:** touchpad, keyboard, slides, and the laptop's screen live on the phone.
- **Share:** text, files and screenshots, both ways.
- **Computer:** battery and storage, dark screens, brightness, lock, sleep, restart and turn off.

## Who can use it

- One phone only: the one you paired. Nothing else on the network gets an answer.
- It works on your own Wi-Fi only, unless you turn on **Away from home**. Then only your paired phone gets through the tunnel, and it shows nothing before your PIN. Five wrong PINs turn it off.
- Your laptop makes its own certificate. The key that signed it is destroyed right after.
- Control, files and closing apps need your PIN.

## Good to know

- It can't wake a laptop that is off or asleep.
- Windows records a black screen while the laptop is locked.
- **Update:** download the new zip and run **Set up** again. Your phone stays paired.
- **Remove:** double-click **Remove Deskhand** in the `Deskhand` folder in your user folder. Then delete the certificate in your phone's settings.

More detail is in [README.txt](README.txt). Includes [Node.js](https://nodejs.org) and the [Inter](https://rsms.me/inter/) font, each with its own licence.
