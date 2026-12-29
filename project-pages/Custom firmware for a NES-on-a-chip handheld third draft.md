# Custom firmware for a NES-on-a-chip handheld: third draft

Bargain handheld consoles like the subject of this series offer a great deal of entertainment, especially if you approach them not as a user but as a reverse engineer.

Figure: three of the 240 games, Battle Plan, Panzer Fly Car and Fairy’s Treasure.

Some of the games on this system have a strangely beautiful aesthetic, but I would much rather run original NES games on it, without hardware modifications beyond reprogramming the flash.

### What this is not

This series is decidedly not a primer in forensic firmware analysis. All the work conducted here leans heavily on an LLM, and I do not claim to have the expertise to explain the finer details of things like 6502 assembly. Much as for you, dear reader, this is an exercise in learning and developing new techniques for me.

I used DeepSeek V4.1 to help with analysis and coding, to flatten the learning curve enough not to lose motivation and to learn more by doing more. If you are along for the ride, strap in! If not, I hope you still find the source I publish useful. (See [GitHub - RauchSchall/CVT: CVT VT18 emulator · GitHub](https://github.com/RauchSchall/CVT) )

I am not going to host ROMs. If you attempt to recreate this work or build on it, dumping your own unit’s flash comes essentially for free along the way. That said, the system holds some surprises, and it would be rewarding for other interested people to dig deeper than I did.

So, without further ado, let’s dig!

## Act 0: Target inspection

Figure: the patient, a QSS Retrogamer (retailer product photos 3012133\_8711568141181-111\_01\_wsgwbg.avif and 3012133\_8711568141167-110\_01\_awgbly.avif).

The unit we are looking at is a QSS Retrogamer, a handheld sold in Europe by the Dutch retailer ACTION, boasting a full 240 games in six categories. It is shaped like a Game Boy Pocket, but it has a color display and no cartridge slot.

The system is built around a VT18 system-on-chip from the manufacturer [V.R.T](http://www.vrt.com.tw/). It belongs to a big family of “NES-on-a-chip” designs that contain a 6502-style processor, a picture processing unit (PPU, called the Graphic Unit in the VT18 datasheet) and an audio processing unit (the datasheet’s Sound Unit). Together, these replicate the originally discrete design of Nintendo’s classic 8-bit console. The original NES-on-a-chip concept went through several extensions, and additional modules were added throughout the lineage of the VTxx family.

The firmware on this particular board is a menu with six categories, each opening onto a list of games. Some of these games make more or less full use of the VT18’s capabilities and seem to be purpose-built, while others were used in a wide variety of systems before this one. Importantly, the VT18 at its core still supports running original NES ROMs, with a few important exceptions. The whole firmware lives in a single sixteen-megabyte flash chip.

Figure: the board (board.png).

Before diving into the flash, it is worth a quick look at the PCB and what it tells us. The cost-cutting measures in this design are extreme: this is not even a two-layer board. The system relies on a single layer of traces, so there are no vias and very few drill holes. The board also has a substantial number of unpopulated SMD footprints, which suggests that the components were rationalized away once it was decided that, at this price point, filter capacitors are a luxury reserved for better-paying customers. Naturally, the main SoC is hidden under a black epoxy glob that covers a die bonded directly to the board. Identifying the IC is our first task. A preliminary internet search pointed me towards the V.R.T. SoCs as candidates.

Figure: a Reddit thread about a similar handheld (reddit.png). A commenter suggests that the blob houses a VT02, maybe a VT03.

*I spent more time than I want to admit on the VT02/VT03 theory, until I found another oddity that finally stopped me in my AI-fueled odyssey and had me reconsider things from first principles. The handheld ships with a potentiometer that serves as a volume control. No off-chip ADC is used, and the trace enters the glob directly, as a raw voltage, in its lower right quadrant. If we were dealing with a VT02 or VT03, this could not be possible, simply because those chips have no ADC. Moreover, once I had become suspicious, an even more glaring oversight became clear: neither the VT02 nor the VT03 is capable of driving an LCD directly at all!*

Browsing the charmingly 1990s website of the SoC manufacturer revealed the best-fitting candidate, the VT18. Only a chip like this would explain an analog potentiometer input, no external LCD driver and a speaker wired straight to the chip.

With that settled, I turned to finding a suitable point of entry. The handheld has no identifiable JTAG or SPI interface. All 240 games, the menu, the music and the code that glues them together sit in a single sixteen-megabyte flash chip, soldered to the board in a fifty-six-pin TSOP package and hard-configured to read mode.

To reprogram the flash, I would have to take it off the board, put it in a programmer (a Raspberry Pi doing flash-programmer duty in my case), write the image, verify it by reading it back, and solder the chip back on. A fine-pitch chip tolerates this treatment only a limited number of times, so whatever I did, I could not afford to develop the way I normally would on an embedded system, with many flash cycles and testing on the device.

Instead, I decided to take a page out of the digital VLSI designer’s playbook, where it is common to build a software model of the hardware as a verification platform and to develop iteratively in simulation before ever moving to hardware. To stand a chance of building a suitable model, my plan was to use a dump of the unit’s flash as a development aid. If my model could faithfully emulate the included 240 hardware-proven games, I could hope that this would be sufficient coverage for a usable model.

Another side effect of the parallel flash was that I had to do without ever probing the memory interface during operation, since I do not have a logic analyzer capable of fully interfacing with a parallel flash. Besides, I thought it would be fun to start with raw bits only and see how much I could learn, using the lack of tools as a reason for more complex agentic analysis. To stand a fighting chance, the VT18 datasheet was used to fill in the remaining blanks about low-level functions I could not observe directly. The resulting emulator, CVT, is the heart of the repo.

## Act 1: Dumping the firmware

The ROM of the system comes in the form of a Spansion S29GL128N, a parallel NOR flash. Its data bus is 16 bits wide, and its address bus covers 23 bits, enough to address all sixteen mebibytes. Reading is straightforward: you put a binary address on the address bus, pull a control pin low, and the contents at that address appear on the data bus. Writing requires a specific sequence of commands: you erase a whole sector first and then poll repeatedly to see whether the operation is done.

Figure: pinout of the flash chip’s 56-pin TSOP package (flash.png).

The crux: I had no device that could interface with this flash cleanly, because of the sheer number of GPIOs required. Being slightly short of the funds for a proper programmer, I made do with what I had, a Raspberry Pi 2 Model B v1.1. The plan was to build a hat that interfaces with the flash and dumps its secrets in the cheapest possible way, using the forty-pin header. I designed the hat PCB in KiCad around an MCP23017, a sixteen-bit port expander that the Pi talks to over an I²C bus. The resulting interface looks like this:

- **Straight to the Pi:** all sixteen data wires, the lowest six address wires, the top address wire, and the chip’s read and write strobes.
- **Through the expander:** the sixteen middle address wires, set by sending two bytes over I²C.
- **Tied off on the board:** chip-enable, write-protect and reset sit at fixed levels, and the chip’s “ready/busy” pin is not connected at all.

Once the two I²C pins are counted, that adds up to twenty-seven of the Pi’s twenty-eight general-purpose pins. Phew!

The expander could slow the interface down significantly, but when you read a chip front to back, consecutive addresses change only the lowest bits, and those are wired straight to the Pi. The expander has to be updated only once every sixty-four words. The software, a C program of roughly five hundred lines, maps the Pi’s pin registers directly into memory, so flipping a pin sould cost a mere hundred nanoseconds or so.

The resulting tools can read the chip’s ID to check that the wiring is right at all, dump all sixteen megabytes to a file as raw words, and write a full image back.

Figure: signal-2026-12-21-19-29-22-036.png

I took a lesson in cost saving from the handheld and did not populate the passives I had originally intended for stabilizing the I²C interface. As expected, spurious false reads and writes happened throughout the project, but comparing repeated reads to ensure validity easily countered them.

Figure: signal-2026-12-21-17-17-34-914\_008.jpg

I have published the flash dumper and the PCB design files as part of the \[REPO\].

A word of caution: I initially read the chip three times in a row, got the same SHA-256 each time, and wrongly concluded that my image was valid. In fact, the flash contents were shuffled, because the software had the expander’s two address banks swapped relative to the schematic, which caused me much pain down the line.

*It really paid off to keep the hardware simple and flexible: design for failure, so to say.*

To diagnose whether the interface works properly, I also wrote a small test program that walks the expander’s outputs one pin at a time, which lets me check for faulty solder joints or shorts.

Later, in Act 3, the gb\_write utility was used to program a custom image into the flash. Its bus timing is derived from the flash’s datasheet, although the datasheet minimums gave false polling failures on my board, so the defaults use more generous steps of 5 µs.

## Act 2: Building an emulator

After I had all 16 MB of ROM in my hands, it was time to start the analysis in earnest.

### A first peek

The handheld’s main menu has six categories: ACTION GAMES, FIGHTING GAMES, SPORT GAMES, SHOOT GAMES, RACING GAMES and PUZZLE GAMES.

Figure: the category menu as rendered by my emulator.

My first approach was to find a list in the flash that says which game belongs where. The assistant found six short records, each containing a submenu title that I had also seen on the hardware: “45 IN 1” was one, another category is labeled “18 IN 1” and contains nineteen games, and another is “80 IN 1” with seventy-nine. The real counts, 45, 13, 19, 67, 17 and 79, add up to 240. (...Disregarding two hidden “40 IN 1” records with no games, again another mistery I chose to conveniently ignore here)

Strangely, the title list contained roughly thirty extra names (BICYCLE, BUG CATCHER, OCTOPUS and others) that never appear in the menu on the hardware. Curious! What if there was a secret mode that unlocked these games? 

With the initial survey done, how would I find the boot sequence, and the code that goes with it? These early sections were what I needed to analyze to come up with my own bootable ROM. Yet the boot sequence remained elusive. Maybe the datasheet would reveal the low-level register writes I could expect as part of a startup routine, such as enabling the LCD or playing the menu theme.

After reviewing the datasheet, I had my agent code up a simple 6502 disassembler and tracer that prints the instructions as they are executed. However, any register I could imagine being part of the boot sequence was written several times, or was missing altogether!

Of course, the sensible next step was to check whether someone else had already emulated the VT18.

The chip’s own vendor published [development resources](http://www.vrt.com.tw/download.htm), among them a precompiled emulator called EmuVT. According to the repo’s notes, this kit was written for the VT03, an earlier chip, and its manual is dated June 2005. The sample code showed how a menu launches a game: write six configuration values, then jump through the processor’s own start-up pointer as if the whole machine had just been reset. I could see the identical pattern at 73 places in my flash. Everything fit. However, try as I might, I was not able to boot my ROM in EmuVT at all. \[To check: I could not open the vendor’s download page from here, and I found no count of 73 in the repo. Where does that number come from? And where did you get the kit, or who uploaded it?\]

My next plan was to go all out: I tasked DeepSeek V4.1 with the reverse-engineer-anything (REA) skill to reverse engineer the vendor emulator into C++, and then to use that source as the starting point for my own tailor-made emulator, specific to the hardware at hand.

### Tangent rant on LLM-driven documentation

*Throughout the project, the biggest thing I had to battle was the agent’s propensity to document hypotheses that later sessions would read back as facts. Since I did not review the documentation between sessions, later corrections by human intervention were ineffective, and more than once I had the agent fall back to old, disproven ideas. It was surprisingly hard to convince it to forget a phantom external SRAM, for instance! The datasheet mentions one as a possibility, but notes that it is unavailable in the 16-bit flash mode this board uses. An earlier note had even recorded 8 KiB of RAM at 0x6000 as hardware-observed; that claim was later retracted. Another time, the agent got hung up on the idea that there is a hidden ROM that initializes the RAM.*

*At some point, I resorted to a different development approach: instead of amassing a vast catalog of observed mechanisms, the emulator code itself would undergo iterative refinement, implementing any observed behavior. With every refinement, I triggered a series of verification tests (navigating into every game, performing one long trace of instructions, starting with different seeds for the RAM initialization, and so on). Ironically, what I had my agent do was what I would strongly discourage any human from doing: using code as documentation.*

The emulator created this way crashed within its first few instructions. Externally driving the XRESINIP pin to 0 or 1 selects one of two different program reset vector banks:

- **XRESINIP = 0:** the reset vector at 0x07FFFC holds 48 F9, which points into the flash at 0xF948. The code there soon depends on a value read through a pointer nobody has set up, so I initially discarded it as a possible boot location for our system. 
- **XRESINIP = 1:** the reset vector at 0x17FFFC holds B0 E1, pointing at 0xE1B0. This looked much more promising!

The datasheet prints a table of every instruction the CPU understands. The firmware uses eleven encodings that this table does not list, most of them additions from later 6502 variants: incrementing and decrementing the accumulator directly, pushing the X register, and a couple of extra ways to test bits. Adding them removed one wall after another, though each fix revealed the next wall behind it. The startup routine disables interrupts and decimal mode, switches the picture processing unit off, and waits for it to settle by watching its status register for three frames. It sets the stack pointer. It pokes the sound registers, wipes the processor’s RAM clean, clears video memory, loads a palette, starts a sprite copy, and begins calling helper routines. That made 24.3 million instructions of a real program, most of them admittedly the firmware idling in its main loop! What came out of this was a boot straight into a game: Fairy’s Treasure. The biggest surprise, though, was that nowhere along the way did I find the actual menu.

This is when I remembered the titles in the flash that do not exist in the 240-game set, which strengthened a sneaking suspicion: this trace had to belong to an altogether different system, that allso contained Fairy's Treasure by coincidence! Giving more attention to the XRESINIP = 0 path finally delivered the real breakthrough.

Looking at the firmware’s machine code with an ordinary disassembler produces nonsense for large stretches. The reason is that the chip can be told to swap two bits (bits 4 and 5) in every opcode byte it fetches, so the code sits in flash in a lightly scrambled form, and a control register (0x411C) switches the descrambler on and off. The data is not scrambled, only the instructions. The stock menu flips the descrambler on and off every frame by writing 0x05 or 0x07 to that register (the two values differ only in bit 1, which the datasheet names PCMBEN), and five of the games use a second scrambling variant.

Implementing the scrambling in the emulator, I was at last able to get a few instructions further. What finally led to the main menu was one more discrepancy with the datasheet: the chip is supposed to fetch its interrupt vectors from RAM when a certain bit is set, but the firmware sets that bit and never fills in those RAM vectors, so only the vectors in ROM work (see the list below). The polarity of the interrupt-enable bit and the active level of the user buttons (all active low) had already been corrected during my earlier attempts on the other path. With that, I was able to boot into the main menu! \[Fact check: rewritten to match the repo’s dates. Interrupt polarity was settled on October 12 and 18, button polarity on October 28 and 29, the scrambling was found on November 13, and the empty RAM vector table that stalled the menu boot was resolved on November 14. Your draft put the polarity fixes after the scrambling. Please confirm this is how you remember it.\]

I then entered an iterative loop that used the ROM as the verification oracle: the agent entered every single game from boot, went deep into gameplay and took a screenshot. I assembled these into “contact sheets” that made them easy to review at a glance. I flagged what looked visually implausible and, in some cases, compared against gameplay screenshots taken from YouTube video reviews.

Throughout this mostly automated process, I uncovered some discrepancies with the datasheet, as well as some differences from a classic NES:

- **NMI enable (bit 7 of 0x2000):** the datasheet (p. 37) says that 0 enables and 1 disables the vertical-blank interrupt. Every single game writes 1 to enable it.
- **IRQVS (bit 0 of 0x411C):** when it is set, the datasheet says the IRQ and NMI vectors are fetched from RAM (0x0FFA to 0x0FFF). The firmware sets it but never writes those RAM vectors, so the games only work if you ignore the bit and keep using the vectors in ROM (0xFFFA to 0xFFFF). This was derived from the flash image and is not proven on silicon.
- **VSYN (bit 7 of 0x2002):** the vertical-blank flag, the bit a game polls to find out whether the picture is currently being drawn, is **not** cleared when you read it, unlike on a real NES. One game (TACTFUL MONKEY) is the sole witness to that and looks completely broken if you get it wrong.
- **OAM DMA (a write to 0x4014):** on a real NES, copying sprite data into the picture processing unit freezes the processor for about five hundred cycles (513). On this chip, apparently, it is free. Sixty-eight games change their behavior if you charge the cost.
- **CPU5M (bit 7 of 0x411C):** the processor runs at about 1.8 MHz when this bit is clear, but five of the games set it on their own to switch to a faster 5 MHz mode. Force the fast mode for everyone, and a game called PATHWAY stops responding.

My last step, once I had an emulator that could play every game, was to take an inventory of every hardware register the ROM ever touches, together with the values it writes. A custom firmware that pokes anything outside that list steps off the known map. That list turned out to be a rather good predictor of trouble in Act 3.

## Act 3: Designing a custom firmware

If you’ve ever flashed something, watched it do absolutely nothing, and then stood there holding a soldering iron and questioning your life choices, you will feel right at home.

With the emulator as a hardware model for verification, I could set to work designing my own ROM. I hope you, dear reader, forgive me for not distributing the resulting ROM. Instead, I am going to provide some of the tooling I used to pull this off.

The chip builds a frame out of 8-by-8-pixel tiles, and each half of the screen can reference only 256 distinct tile patterns. If I want to display a splash screen with more than twice that many, the art has to be subsampled: a fitting algorithm picks 256 compromise tiles per half that make the picture look least wrong, and the palette gets mapped into the chip’s 12-bit color space.

For my custom menu, I made good use of the stock ROM as a template and of the SDK programming example. Bit by bit, I got my games, my boot screen and my menu to pass in the hardware model. Additionally, I used a second NES emulator, FCEUX, to automatically compare frames from my VT18 emulator against a valid reference. In the final review, 18 of the 26 entries in my custom menu had such an FCEUX reference: 7 matched closely, 9 differed in coherent ways such as timing or palette, and 2 ended in different game states. The other 8 entries I inspected by eye. No garbled tiles showed up at the tested frames, which is comparison evidence, not proof on the handheld.

*I flashed.*

*I soldered the chip back into the unit.*

*The display stayed black.*

*The speaker stayed silent.*

*Nothing.*

*Not a flicker, not a click.*

To make sure there were no bugs in the flash writer and reader, I flashed the original firmware back onto the chip. It worked flawlessly, which eliminated the board, the chip, my soldering skills and the programmer, and left only one suspect: the image itself, and an emulation gap that had given me a false sense of confidence.

Later analysis revealed that, in an attempt to produce a clean custom ROM image, I had inadvertently left out some low-level helper functions. By then I was under significant time pressure, so I again took a lesson from the original designers and modified the existing ROM to my needs rather than starting from scratch. I hoped that this way I would not first need a full understanding before getting something that runs acceptably.

The stripped-down image went on the chip, the chip went back on the board, and this time the screen woke up. My boot picture appeared. Then my menu, with my game list, cursor and all. It had survived the trip from the emulator to silicon. I picked the first game on the list, Alien 3, and pressed start.

The screen went black. The speaker went silent. Pressing reset dropped me back at the menu, as though nothing had happened.

The emulator, of course, booted games just fine, so something it did not yet capture had to be missing. The stock firmware copies a small helper routine from flash into RAM at 0x0208. Running from there, it writes a fixed sequence of values to the chip’s control registers: the bank registers 0x4107 to 0x410B and 0x4100, two further registers, 0x4139 and 0x413F, whose purpose I could not find in the datasheet, and 0x2018 and 0x201A. It then clears the 256-byte page at 0x0300 to 0x03FF, writes 0x05 to 0x411C to switch the opcode descrambler off, and jumps through the reset vector (JMP (0xFFFC)) straight into the game’s own reset code. The game then runs its own preamble to finish setting things up.

The page clearing was the first thing my version lacked. The stock game is entered with that page of RAM clean, but my routine could not clear it, because my own launch code lived in that very page. So I moved things around and added the clearing.

With that, I got some of my games to actually load in hardware! The games that failed were all copying a block of translation code, the mapper shims, into RAM. Many NES games use cartridge mapper chips (MMC1, UxROM, CNROM or the VRC family, for example) that this chip does not provide, so a small piece of shim code intercepts each game’s bank-switching writes and converts them into the chip’s own bank-register writes. Games without bank switching (NROM) or with MMC3 bank switching, which the chip supports natively, did not need a shim, and they all worked. Every game that did need one failed.

To cut down on the number of times I needed to resolder the flash between programmer and handheld, I had my agent create a matrix of tests on the board’s memory and flash that reported each result as beeps of different frequencies. I then recorded the resulting sequence with my phone and had my agent analyze it with a short-time Fourier transform (STFT). The annoyance of resoldering the flash again and again persisted, of course, but being able to create and analyze whole test batteries improved progress.

Much of the trouble with creating a ROM that would boot in hardware came from an obvious coverage gap in the hardware model, so I decided to make the emulation more specific to the board. For this purpose, the memory interface and the specific flash used were modeled as well. Using automated test batteries on the real unit and the extended memory interface in the model, I was able to establish a few things that are important when customizing the ROM for this particular system.

The chip is supposed to have 4 KiB of working RAM; the datasheet says so in its General Description (under “Internal RAM”) and in its address map. The stock firmware happily lives in the lower half of it. The upper half, however, is not independent, as I had expected: whatever you write to it also shows up in the lower half (0x0800 to 0x0FFF mirrors 0x0000 to 0x07FF), overwriting whatever was there. It is entirely possible that this is a behavior that can be disabled, but with no time to lose I decided to press on and investigate it after I had finished a working ROM. The new, adjusted image had every launch routine in the lower half of the RAM address space.

NES games store their graphics (the tile patterns that make up every sprite and background) in one of two ways. Most cartridges contain the tiles permanently in a read-only memory chip, from which the picture processing unit reads them. Some cartridges, however, have no graphics ROM at all. Instead, they carry a small chunk of RAM, and the game **draws its own tiles into that RAM** while it starts up and whenever it needs a new set. That is cheaper, and it lets the game swap its graphics on the fly, so you find it in titles such as Castlevania, Mega Man and Metroid. Eight games in the menu work this way: Castlevania, Mega Man, Bionic Commando, Metal Gear, Indiana Jones, Battle Chess, Metroid and Maniac Mansion.

The obvious fix is to give the game some RAM to write into. The chip’s datasheet documents a register that switches the picture processing unit over to an 8 KiB writable pattern memory on the cartridge side (VRWB, bits 2 to 0 of register 0x2018, datasheet p. 41). My emulator implemented it faithfully, and in the emulator those eight games rendered beautifully.

On the board, they came out garbled, or black.

As a result, the emulator again had to be tightened so that it would **refuse** games a writable tile memory. This way, I was able to reproduce the observed glitches in simulation. The limitations under which I was now working are:

- 2 KiB of usable program RAM (the datasheet’s 4 KiB, minus the mirrored half).
- 2 KiB of video RAM holding the **layout** of the screen. The tile patterns themselves come from the read-only flash.

To the rescue came the NES homebrew and ROM-hacking scene: many classic games have a patched version that moves the graphics into read-only memory and uses a different, better-supported bank-switching scheme. [ROMhacking.net](https://www.romhacking.net/hacks/2453/) is the resource i used most in that regard

Once these reworked games were shown to work in hardware, I had a few slots left in my menu and an indulgent mood. This led to the insertion of demos, included to shamelessly farm hacker cred.

- **FRACTAL** is a small program, written for the NES, that draws a Mandelbrot set in two colors and stops. It is available from [mariogazziro’s Mandelbrot repository](https://github.com/mariogazziro/mandelbrot). It comes with its own graphics ROM, so it needs no special help to run on the VT18.
- **BAD APPLE** is a port of the famous animation for the NES, from [0xagvz’s BadApple-NES](https://github.com/0xagvz/BadApple-NES-NROM). It uses the screen layout RAM, and the tile set is fixed. It is the rare animation that fits the chip’s limits, at the obvious cost of resolution.
- **HACK.PNG** is a viewer I made that displays an image of my choosing in four glorious shades of gray.

## Wrap-up

What about the remaining plain 65C02 code on the XRESINIP = 1 path? Research into this system is still ongoing. A cursory glance suggests that this half holds a whole other set of games, used in an altogether different system. The only way I can explain this is that the flash was a repurposed leftover from an earlier production run, and some sectors were never erased. 

The cleaned-up emulator and my tooling for creating your own custom ROMs are available in my \[REPO\], together with the schematics for my Raspberry Pi flash programmer and the corresponding code.

If you have eight bucks to spare, get your own unit, pull your ROM, and start digging. There is a lot left to uncover, and I would love for someone to help me fill in the blanks! 
