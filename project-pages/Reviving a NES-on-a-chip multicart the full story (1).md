# Reviving a NES-on-a-chip multicart: the full story

Dec 19, 2026 · @Richard

## Part 1: A flash programmer made of a Raspberry Pi and stubbornness

There is a certain kind of consumer electronics that seems to exist mainly to be taken apart. You know the type. A plug-and-play console, or a cartridge the size of a paperback, with “240 in 1” printed on it in a font that was last fashionable in 1994. It costs less than a single genuine game used to, and inside there is usually a black blob of epoxy, a few passives, and one flash memory chip holding every game on the menu. Most people play it for an afternoon and put it in a drawer. A smaller group of us look at the board and think: I wonder what it would take to put *my* games on this.

This is the story of finding out. I’m going to tell it in eleven parts, in order, hiccups included. It runs a little over fifteen weeks and lives in two Git repositories: the first, called simply GB, holds Parts 1 to 5, and the second, a clean rewrite, holds Parts 6 to 11. If you’ve ever flashed something, watched it do absolutely nothing, and then stood there holding a soldering iron and questioning your life choices, you will feel right at home.

One piece of equipment shows up in every part, so it gets its own post first. This post cheats on chronology: it follows the flashing hardware from its first design to its last use. Parts 2 to 5 then wind the clock back to September and walk forward. If you’d rather meet the reverse engineering first, skip to Part 2. Nothing here is a prerequisite except the idea that a chip soldered to a board is a chip you cannot casually change.

### A chip with no door

The handheld has no cartridge slot, no debug header and no manual. All 240 games, the menu, the music and the code that glues them together sit in a single sixteen-megabyte flash chip, soldered flat to the board in a fifty-six-pin package. The part is a Spansion S29GL128N, and it is what engineers call parallel NOR flash. That is the old-fashioned, friendly kind. There is no clever protocol. You put an address on one set of wires, pull a control pin low, and the contents of that address appear on another set of wires.

The chip has sixteen data wires. Because it is addressed in sixteen-bit words, it has twenty-three address wires, which is exactly enough to name each of the 8,388,608 words in its sixteen mebibytes. Add a handful of control pins (read, write, chip-enable and friends) and that is the whole interface.

Friendly, but wide. Reading it by hand is out of the question, and writing it is worse, because a flash chip does not simply accept new data: you have to send it a specific sequence of commands, erase a whole sector, and then ask it, repeatedly, whether it has finished. So the plan, from the very beginning, was a purpose-built board that could hold this chip and talk to it from a computer.

### Twenty-seven wires and a trick

The computer I chose was a Raspberry Pi 2 Model B, and the board is a “HAT”, an add-on that plugs onto the Pi’s forty-pin header. I designed it in KiCad. The library files I downloaded for the chip’s symbol and footprint are timestamped 22 August, which means the board was under way at least two weeks before the first commit, and well before I had any idea what was on the chip.

Then comes the arithmetic problem. Sixteen data wires plus twenty-three address wires plus control signals is far more than a Raspberry Pi has to offer. The solution is an MCP23017, a sixteen-bit port expander that the Pi talks to over a two-wire serial bus called I²C. The division of labour looks like this:

- **Straight to the Pi:** all sixteen data wires, the lowest six address wires, the top address wire, and the chip’s read and write strobes.
- **Through the expander:** the sixteen middle address wires, set by sending two bytes over I²C.
- **Tied off on the board:** chip-enable, write-protect and reset sit at fixed levels, and the chip’s “ready/busy” pin isn’t connected at all. The software finds out whether the chip has finished a job by asking it, which it answers through one of its data bits.

That adds up to twenty-seven of the Pi’s twenty-eight general-purpose pins, including one that the HAT standard normally reserves for identifying the board. Not much slack, but enough.

The trick is about speed. I²C is slow, and the expander is on the slow end of it. But when you read a chip front to back, consecutive addresses only change the lowest bits, and those are the wires wired straight to the Pi. The expander only has to be updated once every sixty-four words. The software, a C program of under five hundred lines, also maps the Pi’s pin registers directly into memory, so flipping a pin costs around a hundred nanoseconds. The README predicts a dump speed of two to five megabytes a second. I never wrote down what it actually achieved, so treat that as a design target and not a result.

The tool has three jobs. First, read the chip’s identification code, to check that the wiring is right at all. Second, dump all sixteen megabytes to a file as raw words. Third, dump just a range, for when you’re debugging. (The README’s idea of the identification code to expect is a manufacturer value belonging to Micron. The part number starts with S29, which is Spansion’s prefix. It’s the kind of detail I would catch in anyone else’s code review. The commit log will return to the subject in October.)

### The first commit, and the first “success”

The first commit in the GB repository is dated Sunday, September 6th, at ten to seven in the evening. It is titled “Add GB flash dumper (GB\_SW) and PCB design files”, and it lands thirty-nine files at once: the dump program, a README, the chip’s library files, the files a board house wants (plot files, drill files, a parts list and component positions), the datasheet for the chip family, and, I’m embarrassed to report, a diagram of the Pi’s pin header in case I’d lost count. Over forty-five thousand added lines, nearly all of them KiCad’s output.

A word on the name. The folder is called GB, and the README calls the tool a “Game Boy flash dumper”. The machine is not a Game Boy. I’d call this a naming accident, except that the notes I later wrote for my AI assistants had to state, in so many words, to treat this as a NES-on-a-chip multicart and not as a Game Boy ROM.

The next milestone is a commit on September 15th, at 20:23, titled “successful dump”. It is the first time a complete sixteen-megabyte image enters version control. A commit title like that implies there were unsuccessful ones before it, and I am not going to dispute the implication. My notes from the following days say that three independent dumps agreed with each other, bit for bit. That felt like proof. Please hold that thought until Part 4.

### When the programmer is the suspect

Here is where the hardware nearly takes the story hostage. In mid-October the reverse engineering ran into a wall that no amount of emulator work would get past, and the eventual explanation was that some of what the Pi had read out of the chip was wrong. The commits of October 14th read like a pit stop: “Fix flash address mapping and GPIO/I2C handling”, “Make flash dump failures fatal and remove invalid ID/reset operations”, “Harden flash dumper GPIO and expander initialization”, “Clamp default dump range to remaining flash capacity”. Later that day: “Make flash dump address and read timing conservative”, followed on the same evening by a note that the conservative delay could be trimmed down again. By October 16th there’s a “second dump with delays”. The story of how I found out belongs to Part 4, but the engineering lesson belongs here: a flash dumper that reports success when it has not read the chip correctly is worse than no dumper at all, and the first thing the fix did was to make every failure fatal.

On November 1st, a script appears whose purpose is to sanity-check a dump for exactly this class of fault: crossed address lines, swapped byte lanes, and nonsense in the spot where the chip looks first when it powers up. It should have existed on September 15th.

### Teaching it to write

Everything so far was read-only. The programmer became a writer when I started building my own images, and the commit log turns accordingly. On November 20th the dump program gets a sibling, a utility that programs an image into the flash, built from the same build file. The same day, the dump program loses its fixed 270-microsecond settling delays and a pile of redundant I²C traffic. On the 21st, the write program’s bus timing is rederived from the chip’s datasheet instead of from caution, and two branches (one for writing, one for faster reading) are merged.

Then comes the most sensible commit in the whole sequence. On December 6th the notes record that the fast read path has been verified on hardware, and, in the same breath, the write program’s default is set to the conservative, hardware-verified timing. Reads can be fast, because a wrong read can be repeated. Writes are slow, because a wrong write costs you a soldering session.

The last entry is from December 10th: a small test program that walks the expander’s outputs one pin at a time, which is the traditional way to discover that the wire you think is address line 12 is actually address line 13, or nothing at all. When the board misbehaved on December 19th (Part 11), the symptom was a chip that gave the same answer to every question, which is just what a missing connection looks like, and just what a test like this exists to catch.

### What the loop costs

Strip away the electronics and the programmer comes down to a ritual: heat, lift the chip off the handheld, seat it in the adapter, read or write, read it back twice and compare, heat again, put it back, and press the power button hoping for a picture. I did it about a dozen times. Fifty-six fine legs tolerate that for a while, and then one of them starts to remember what it went through.

That cost is why the rest of this story exists. If flashing were free, I would have changed one thing at a time and looked at the screen. Because it wasn’t, I needed a software replica of the whole machine, accurate enough to trust, and that took me down a long road. It begins in September with a freshly dumped sixteen megabytes, a lot of confidence, and a completely wrong idea of what chip I was holding.

## Part 2: A confident answer about the wrong chip

By the evening of September 15th I had a sixteen-megabyte file, a handheld that I knew worked, and an idea. The idea was written down early, at the top of the briefing notes I kept for my AI assistants: get the stock firmware running in an emulator first, then use that emulator as a safe place to test modified images, and do not flash anything experimental to the real hardware until both of those are proven. It is, in retrospect, the best paragraph in the repository. It is also the only thing from the first month that I never had to retract.

Everything else, I had to retract. That is not a figure of speech. There is a file for it.

### My colleagues don’t take lunch breaks

Most of the colleagues in this story are language models, and the notes in the repository are written for them as much as for me. A model that joins a session cold knows nothing about the project, can’t ask follow-up questions across a night’s sleep, and will cheerfully treat a hopeful sentence in a note as an established fact. So the notes grew into a small library: a list of proven facts, a current state with a plan, an agenda, a working-context file that opens with “You are assisting with reverse engineering and emulating a 16 MiB flash dump”, and, eventually, a handover note.

The commits show the rhythm. On the evening of the 15th, within about three hours of the “successful dump”: “added notes”, “added prep doc for agent”, “big push”, “added sesh”. On the 16th: “external session”, and then, at four in the afternoon, “crappy agent at work”. I’ll leave it to you to decide whether that was a review of the agent or of my prompting.

### A confident answer

The briefing notes said the handheld was built around a Sunplus VT02 or VT03, one of the NES-on-a-chip designs, in the same family as a cheap 260-in-1 handheld called the CoolBoy RS-8. This was not a wild guess. MAME, the big open-source emulator, already had a driver for that handheld. The flash size matched the family. The flash was organised as 2,048 slices of eight kilobytes each, which is how that family sees its memory. The code decoded as ordinary 6502 machine code. Every checkbox I could think of was ticked.

What I hadn’t ticked was the one box that could have said otherwise. The firmware MAME shipped for that handheld turned out, when I compared, to be an entirely different program: half the size, every byte stored twice, and a flat list of games where mine had a two-level menu. My notes record that fact and conclude, reasonably, that the MAME driver was only useful as a source of chip behaviour, not of menu behaviour.

So I borrowed the chip model, built MAME from source on my own machine (the resulting executable is 551 megabytes; the repository also briefly held the installers for the libraries needed to build it, because I committed them by accident), and patched it. In parallel, an AI assistant wrote a stripped-down emulator in Python that could run the code without a screen. The notes of those days are full of the words SOLVED and VERIFIED. The reset path, for instance, was marked solved on the 15th: I knew which part of the flash the processor first reads, and I knew the first few instructions it executes.

### Counting to 240

Some of this work was unambiguously good, and it survived. The menu has six categories: ACTION, FIGHTING, SPORT, SHOOT, RACING and PUZZLE. Somewhere in the flash there had to be a list of which game belongs where.

The assistants found it: six short records at fixed places in the flash, each containing a marketing name like “45 IN 1” and a real count. The names are, naturally, fibs. One category is labelled “18 IN 1” and contains nineteen games; another is “80 IN 1” with seventy-nine. The real counts, 45, 13, 19, 67, 17 and 79, add up to exactly 240, which is a satisfying number to hit when you are trying to decide whether to trust anything.

The game titles themselves turned out to be plain text in the flash, about a dozen per page, in one long alphabetical stream, stored twice. The category names, strangely, appear nowhere in the flash as text. They are drawn as pictures. Meanwhile there were a couple of dozen extra names in the title list (BICYCLE, BUG CATCHER, OCTOPUS and friends) that never appear on the menu at all.

To match titles to categories, I did the one thing a model can’t do: I sat with the handheld and wrote down what was on the screen, category by category. My first transcription came to 238, two short of 240. The missing pair turned out to be two places where two games are displayed on a single line (SUBMARINE and TUNNY; FRANTIC MOUSE and FREECELL). With those split, the lists matched the flash’s own counts exactly. It remains the most reliable thing in the September notes.

### The hidden helper

Then came the idea that cost me the next two weeks.

I asked the assistants to search every byte of the menu program for any instruction that reads the controller. They found none. The menu code never looks at the buttons. And yet pressing the buttons moves the cursor. The obvious conclusion, and the one the notes drew with great confidence, was that something other than the program was reading the buttons: a hidden circuit inside the chip that handles navigation, keeps track of the cursor, prepares the screen and launches the game. The notes gave this circuit a name and an official-looking section number.

So we built it. An assistant wrote a software model of the hidden circuit, and then a second program to check it: twenty-five checks, covering power-on, moving up and down between categories, moving along a list and pressing A. All twenty-five passed. The model was then ported into the C++ source of MAME and compiled.

One detail helped the confidence along. The chip’s own vendor publishes a development kit, and its sample code showed how a menu launches a game: write six configuration values, then jump through the processor’s own start-up pointer as if the whole machine had just been reset. The kit was real, the pointer was real, and I could see the identical pattern at 73 places in my flash. Everything fit.

### September 16th: the retractions

The handover note is dated the 16th. It was written by a fresh assistant that I had asked to take over and double-check, on a machine without MAME and without the ability to look at pictures. (Its own list of limitations includes “no image viewing”, which makes the job of reverse engineering a video game menu a bit like proofreading a poem in a language you can’t read.) Its summary sets out what was wrong:

- A high amount of picture-memory traffic does not prove a game is running. It only proves something was loaded.
- There is one 6502 in this chip and no second processor. I’d said so myself, firmly, and the note records it as “Owner correction (authoritative)”. The hidden helper was a convenience in the emulator, not evidence about silicon.
- The emulator that shows my menu is a different handheld’s menu. Its settings were of no use for mine.
- The real device goes straight to the menu. There is no logo. Any logo an emulator showed me was the emulator being wrong. (I’d watched this machine power on enough times to know this and not tell anyone.)
- Twenty-five out of twenty-five is the internal consistency of a model, not proof of anything about hardware.
- The reset path was “solved” only in the sense that the very first instructions ran. After that, the boot code parked in a waiting loop and never reached the menu.

Then, in bold, the sentence I think about most often: **Zero titles have a verified launch.**

I’d like to be generous to the September version of me. It built a catalogue that’s still correct, a method of checking its own work, and a handover note that’s a model of honesty. It also stared at the wrong chip for a week.

### Twelve days of silence

The next commit in the repository is dated September 28th. Nothing in the log explains where the twelve days went. The commit just before it, “running driver”, adds a MAME driver file named for the “240 in 1” machine. The one after, “reworked summary”, rewrites the project’s central document from scratch. Its first scoping line reads: *The working hardware model is VT18, not VT03.*

In Part 3, I find out why that sentence is bigger than it looks.

## Part 3: The datasheet becomes the boss

Thirty-three seconds. That is the gap between the two commits that ended Part 2: the first adds a MAME driver for a machine built around one chip, and the second announces that the machine is built around a different one. I’d love to report a dramatic moment of discovery in between. The log offers nothing of the kind. The two files were plainly saved in the same sitting, and the only joke in the record is the order in which I committed them.

### What the circuit board had been saying all along

The reasons for the change, as the rewritten summary lays them out, are almost embarrassingly practical. On the handheld’s circuit board, two things connect straight to the main chip: the LCD, and the little potentiometer that serves as the volume knob.

Think about what that implies. The VT03 I had been studying is, as far as I could tell, a chip for plug-and-play consoles that send video to a TV. It has no business driving a small LCD panel directly, and no reason to carry a converter that turns a knob’s voltage into a number. Its handheld-minded cousin, the VT18, has both: an interface for a TFT screen and a built-in analog-to-digital converter. Once you take the screen and the knob seriously, the VT03 theory isn’t merely unproven. It’s the wrong shape.

To be fair to the new theory, the dump seemed to agree with it. Reading the image without running it turned up what looked like an LCD set-up sequence, two writes to the analog-to-digital converter, and a routine that hands control over between flash banks. None of that would have made much sense on a VT03.

The consequences were immediate and brutal. The new summary doesn’t amend the old conclusions; it retires all of them. The reset path I had called solved, the hidden helper circuit and its 25 passing checks, the entire September model of how the machine worked: moved to the history shelf. In their place stood a datasheet, the manufacturer’s own document for the VT18 (revision A9, for the record), which was about to become the most-quoted source in the repository.

It also supplied some hard numbers. The chip has four kilobytes of working memory for its processor and two for video. And it has a start-up pointer, which the datasheet calls the reset vector, stored in the flash in one of two places, chosen by a pin the board designer ties high or low. Which of the two this board used was, naturally, not something a datasheet could tell me.

### A pointer into thin air

When a processor of the 6502 family wakes up, its first act is to read two bytes from the very top of its address space and jump to the address they spell out. Every NES cartridge carries them. Think of it as the “you are here” sticker the processor reads before it opens its eyes.

So the obvious first experiment was to look at both candidate places in my dump and see where each one pointed. The first held the bytes 0F 1F, which spell the address 0x1F0F. That is not an address in the flash. On this chip it falls inside the region occupied by the processor’s own working memory, the scratch space that, when the power comes on, holds whatever it happened to hold. The second candidate pointed at a different address, 0xFEFC, which I’ll come back to, because it matters in Part 4.

An emulator that followed the datasheet to the letter started at 0x1F0F and promptly ran into a “break” instruction, the 6502’s way of saying it has fallen off a cliff. A processor that begins life by jumping into empty memory isn’t booting. It’s crashing with extra steps.

For a moment there was a flicker of hope. At position 0x1F0F in the flash *file* sits a perfectly respectable jump instruction. The notes snuff this out quickly and file it under “numeric coincidence”: a position in a file and an address in a processor’s world are different things that happen to share a number.

By the summary’s own scoreboard, here is where things stood. 352 automated tests passed. Forty-one more guarded the emulator’s strict mode. I had written down fifteen checks the emulator must pass before I’d let it count as a faithful model of the chip, and the score was zero out of fifteen. The menu appeared only through a shortcut that faked its behavior. The one open problem had been given a name I can only call accurate: reset-time memory visibility. In plain words: what can the processor actually see in memory in the instant it comes out of reset? Almost everything for the next two weeks was an attempt to answer that.

### Rules of evidence

This is where the project’s personality changed. September’s method was to build a model that fit what I could see, then check it against itself. October’s method treated the datasheet as the boss and made the emulator admit what it didn’t know.

The commit titles from the first week of October are full of the words “evidence”, “provenance” and “unestablished”. As best I can tell, the idea is to tag every value the emulator’s processor touches with where it came from: the datasheet, the flash dump, or nowhere in particular. A value that came from nowhere, such as a memory cell nobody has written to, isn’t allowed to quietly turn into a plausible number. The emulator stops and says so.

That strictness needed a pressure valve, and the valve was a second mode. The emulator now had a strict mode, which does only what the evidence supports, and a diagnostic mode, which lets you try guesses as long as they’re labeled as guesses. A lot of the early-October drama is an argument over which guesses belong in which mode.

My pick for the best example is from around midday on October 6th. One commit crowns a particular guess as “the educated model”: that the chip quietly mirrors part of the flash into its working memory during reset, so that the first instructions really are there when the processor goes looking. Nine minutes later, another commit demotes the same guess to “diagnostic-only”. Welcome in the lab; not admissible in court.

### Seventy-six commits

October 6th produced seventy-six commits. The first landed at 10:56 in the morning and the last at 10:29 at night, which works out to roughly one every nine minutes for almost twelve hours. Most of them have the fingerprints of an AI coding assistant working in audit mode: titles like “capture VT18 A9 CPU memory-map audit” and “Complete VT18 A9 I/O register ownership map”, followed by fixes for whatever the audit shook loose.

Here is a stretch from mid-afternoon, lightly paraphrased. Each line is its own commit:

- Fix the palette read/write path
- Unify palette mode across reads and writes
- Expose palette state when the self-test fails
- Fix the palette diagnostic for a missing entry
- Pinpoint the palette write failure
- Reset the address latch before the palette self-test

Six commits in under fifteen minutes, all about the table of colors the picture chip can draw with. It reads like a detective story at triple speed: a test fails, the cause turns out to be a wrong assumption, fixing that exposes the next wrong assumption, and so on down the line. A surprising number of the day’s fixes were to the tests rather than the emulator, which is what happens when the exam and the answer key are written at the same time and both have typos.

### The return that wasn’t

Another thread runs through that week’s titles, and it’s the strangest of the lot. It starts from the problem of the start-up pointer. Suppose the firmware’s very first act is a “return” instruction: the kind that pulls a destination off the stack, the processor’s scratchpad of return addresses, even though no matching “call” ever put one there. Then where the chip goes next depends on two bytes of memory that nobody ever wrote, and nobody knew what such memory holds at power-up.

Two bytes make a 16-bit address, which means 65,536 possibilities. That is a small enough number for a computer to simply try them all, and that is what the project did. A commit on October 5th is titled “por seed bruteforce added” (the “por” is power-on reset), and over the following days came parallel, resumable sweeps and a pile of triage tools to sort the results into “leads somewhere that looks like real code” and “leads off a cliff”. As best I can read it, this was a hunt for a needle with no proof there was a needle.

The same strain shows in the version control. On October 6th, a commit declares the stack bytes at that return to be “unestablished”: unknown, and not to be pretended otherwise. Nine seconds later, a commit reverts it. About twenty minutes after that, it’s back again. A day earlier, a commit documenting what the datasheet says about the chip’s block-copy engine went in, was reverted seventeen seconds later, and went in again thirty-five seconds after that. This isn’t version control so much as a coin flip with a paper trail. I suspect the reason is simple: declare a value unknown, and you’ve removed the floor from under all the code that was standing on it.

### Burying the September project

On October 7th, a series of five commits, numbered 1/5 to 5/5, carries the title “Trim repository to emulator, hardware, fabrication, software, and datasheets”. That is a polite way of saying the September project was cleared out of the working copy, MAME driver and all. Everything is still in the history, which is how I was able to read it for Part 2, but the repository’s front door now said what the project had become: an emulator, some hardware files, and a stack of datasheets.

Datasheets, plural. The same day brought a second one, for a sibling chip called the VT16, to cross-reference against. And the VT03, the chip I’d been so sure about, was given a new role in the notes: predecessor. A relative whose habits might hint at the VT18’s, and evidence of nothing.

### Where things stood

By October 8th the emulator was up to version 7. New commits pinned down how the VT18 moves pixels around in memory, and one is simply called “autofix”, a title that tells you everything about the pace and nothing about the content.

I now had a rulebook, a mountain of passing tests, an emulator that refused to guess, and no boot. What I was staring at was a start-up pointer aimed at nothing, and every explanation I could build for it rested on the assumption that the flash image was exactly what the chip contains. Part 1 warned you where that assumption was going, and it was the one thing I hadn’t yet thought to doubt.

The next morning, a commit lands with the title “bootpath detected as faulty”. It doesn’t say what was faulty. Part 4 is about finding out.

## Part 4: Three dumps that agreed, and were wrong

On the morning of October 9th, at 9:40, I committed a change under a four-word title: “bootpath detected as faulty”. It doesn’t say what was faulty, and I suspect I didn’t know. The emulator, following the datasheet to the letter, still crashed on its first instruction. Over the next four days my AI assistants and I tried an impressive range of explanations. Every one of them involved the chip. Not one involved the file I had dumped in September.

### Working backwards

If starting at reset leads nowhere, start from the other end. I already knew where the code that sets up the LCD lives, so the assistants built a tool that asks who calls it, who calls the callers, and so on back toward the reset, like walking a river upstream to find where it begins. The log fills up with titles like “Add VT18 LCD backtrace utility” and “Add recursive hypothesis graph for VT18 LCD callers”. One of them reads “Cap queued hypotheses to prevent reverse graph memory spikes”, which I take to mean that the number of ways back was large enough to eat the computer’s memory.

That same day contains my favorite sequence in the whole archive. In the early afternoon, an assistant commits “Record required flash-seeded startup model from VT18 guide”: the idea that the chip fills its working memory with a copy of part of the flash before the processor wakes up. It was a lovely theory, because it explained the strange start-up pointer. The pointer lands in RAM because RAM would already hold the right code. By evening, two commits from the same assistant relabel the idea “unverified hypothesis” and strip the words “established fact” from the report. A theory with no source is still a hypothesis, however well it fits.

Two days later the assistants went looking for the missing source (“Audit manuals for VT18 reset preload evidence”). Remember that theory. It has a long afterlife.

### A chip that wasn’t there

October 11th is the day the emulator lost a component. At 8:19 in the morning, a commit is titled “Model absent external SRAM on VT18 PCB”: the emulator had been built around a separate memory chip that the board simply doesn’t have. Nine commits across the day bring the tests into line with that.

Another reconstruction of the cold boot marched confidently into the ROM’s copyright notice and tried to carry on from there. The commit that records it is titled, with admirable restraint, “Document false path into ROM copyright header”.

The day’s real news came in two commits of mine. In the morning: “demo added”, the manufacturer’s own demonstration image for the chip, 512 KiB. In the evening: “added vendor software”. The demo was the first working example I had of what this chip’s firmware is supposed to look like, and its start-up pointer is exactly what a start-up pointer should be: it points at a handful of tidy instructions that set up the processor and its stack. Mine pointed into the working memory. The notes of the 12th lay the vendor’s start-up stub next to the dump’s and annotate the difference.

### Not everything was a dead end

The datasheet kept paying out small wins while the big mystery sat there. On the 12th, the emulator learned that the chip’s once-per-frame interrupt works backwards from a standard NES: you switch it on by writing a zero to the relevant bit, not a one. The commit titles say the ROM’s own code and the datasheet agreed on this, which is exactly the kind of independent confirmation that makes the strict approach from Part 3 feel worth the trouble.

### One theory per hour

October 13th has more than fifty commits and reads like someone closing the doors of a long corridor, one at a time.

- A hypothesis that the menu’s game table has 246 entries, the 240 games plus six categories, is tested against the dump (“Analyze 246-entry game catalog hypothesis against flash dump”). The notes can’t make it stand up.
- At 11:00 a “validation workspace” appears. By 11:24 it has marched through phases 0 to G.
- By late afternoon, the complete sweep over all 65,536 possible return addresses from Part 3 is on record, every candidate tried.
- At 6:54 in the evening, I add an essay to the repository: an AI-written research piece on how a chip like this fills its working memory at power-up. It is confident and well organized, and it builds on the premise that the chip boots from NAND flash, copying the first page into RAM in hardware. The question I had put to it said “nand flash”. The part on the board is NOR flash, which is a different animal.
- By 8:18, the flash-copy theory has its own “failure evidence battery”. Followed to its end, it has the processor at address 0x84CE returning from a subroutine it was never called from, using a return address that nobody wrote. The theory has no answer for that, and neither does the evidence.

At 10:17 that night comes one more commit: “Add repair script for suspected flash address-bank swap”.

### The wrong wire

The log doesn’t record what made me look at the dump itself, and my notes don’t either. What it records is the shape of the suspicion: a swapped address bank. In plain terms, large blocks of the image were sitting in the wrong places.

Here is how that can happen without anything looking broken. The Pi reaches the flash chip’s address lines through a port expander and a handful of direct pins (Part 1). The commit titles that follow point at two suspects: how the software mapped address bits onto those pins, and how the expander was set up. If the mapping is wrong, the chip answers every question honestly. It just answers a question you didn’t ask. The data is real, only from the wrong address. Inside each block it all looks perfect: the game titles read as clean text, the sizes are right, nothing reports an error.

And here is the part that took me far too long. A second dump gives the same wrong answers, and so does a third. A scale that reads two kilos light every time passes every repeatability test. My three matching dumps proved that my reader was consistent. They said nothing about whether it was right. Precision is not accuracy, and I had passed the precision test with flying colors.

The fixes that Part 1 listed begin at 7:21 the next morning. By 10:47 there is a commit called “added the corrected dumped flash”. At 11:29: “overwrote with the second assumed fixed dump”. The word “assumed” is doing a lot of work in that title. I had apparently learned something. Then comes the housekeeping, which is where you can feel the size of the damage: “Remove obsolete pre-correction flash failure run artifacts”. Everything the old image had produced was now suspect, and the log shows it being swept out.

### A start-up routine that makes sense

That evening, at 8:19, a new scan starts from the one place an honest processor would: the start-up pointers. The new image (its fingerprint begins 396e) gives two answers, and neither resembles the old ones.

- The first location used to hold 0F 1F, a pointer into the chip’s working memory. It now holds 48 F9, which points into the flash at 0xF948. The notes rate that path weak: the code there soon depends on a value read through a pointer nobody has set up.
- The second used to hold FC FE, pointing at 0xFEFC, which never produced a boot. It now holds B0 E1, pointing at 0xE1B0.

At 0xE1B0 sits a start-up routine that reads like a textbook. It disables interrupts and decimal mode, switches the picture chip off, and waits for it to settle by watching its status register for two frames. It sets the stack pointer. It pokes the sound registers, wipes the processor’s RAM clean, clears video memory, loads a palette, starts a sprite copy, and begins calling helper routines. In other words, it does what the first hundred bytes of almost every NES game do. I had spent weeks looking for this device’s boot path, and it had been sitting in the chip the whole time, just not in my file.

The note that records it is titled, in capitals, READ THIS FIRST, and it is careful about what it doesn’t know. It is a static reading of the code, not a trace of the physical chip. And which of the two pointer locations the board actually uses is a separate hardware fact, set by a strap on the board, that nobody had verified.

Eight minutes later I tried to put the discovery to work: “Add mimic.bin reset trampoline boot experiment”. The idea was to take the shape of the vendor’s demo image, transplant the dump’s start-up code into it, and add a three-byte jump so that the demo’s start-up address leads into the transplanted routine. The accompanying note is scrupulous: not run on the physical board, not validated in the emulator, “a test artifact, not a known-good firmware image”.

### Housekeeping

The next morning, the vocabulary of the commit titles changes. “Correct reset vector evidence and remove stale traces.” “Purge stale alternate-vector traces and correct reset documentation.” “Finish removing stale reset-vector conclusions.” Fourteen minutes after the first of those comes “Default emulator to verified startup path”.

The old theory had momentum, though. Later that same day an assistant makes the copy-flash-into-RAM step in the emulator unconditional. My own commits in these days are called “trace”, “nan trace”, “trace3”, and so on up to “trace 19” on the night of the 16th. Imagination was not the bottleneck.

### Mostly the same

By October 16th I no longer trusted any single dump, mine included. At 9:46 in the evening I commit “second dump with delays”, a fresh read with deliberately slow, conservative timing. At 10:09: “updated the bin - dont freak out its mostly the same”. Then the emulator side catches up in a rush. Two minutes later an assistant commits a change whose title says to stop fabricating the chip’s power-on memory contents from the flash: the emulator should stop inventing what its working memory holds. At 10:21: “Update canonical ROM SHA-256 for corrected dump”. At 10:43: “Make fixed ROM reset mapping the emulator default”.

That is where the flash-into-RAM theory dies. As best I can reconstruct it, nobody disproved it. The observation it was invented to explain simply went away: the start-up pointer now pointed at code.

“Mostly” deserves a footnote. The image I called canonical that night is not the final one either. I’ll get to that in Part 5.

### What I’d tell September me

A dump that reports success and matches itself is a claim, not a proof. The correct response to “successful dump” is to ask what would be different if it weren’t. For a flash chip the answer is boring and checkable: crossed address lines, a start-up pointer that points at nonsense, text that sits in the wrong place. Part 1 said the checking script should have existed on September 15th. Now you know what it would have caught.

The irony is that the strict rules from Part 3 are what exposed the problem. An emulator that refuses to guess keeps hitting the same wall, and sooner or later somebody has to ask whether the wall is in the data. A more permissive emulator would have invented something plausible and booted into a fantasy.

The start-up pointer now pointed at real code, and the emulator could run it. What an emulator that can finally start the firmware does next, which is draw a menu and then argue about whether it is the right one, is Part 5.

## Part 5: Making the menu draw, then throwing out what we couldn’t prove

By the middle of October the bad-dump saga was behind me, and I finally had a start-up routine that read like a program instead of line noise. The next question was obvious. Could the software replica of the chip, the one I was building straight from the datasheet, actually run it?

Not a game. Just the menu, the screen that appears when you power the console on and offers a couple hundred titles sorted into six categories. If a program pulled off the flash chip could draw its own front door inside my emulator, I would have something to build on. If it couldn’t, I would at least have a detailed list of the ways it couldn’t.

What followed was two weeks of the most productive and the most misleading work in the whole project. We got a menu on screen. We also got a great deal more confidence than the evidence deserved, and on October 29th I spent an afternoon taking half of it back out.

### The first lap of the main loop

On October 18th the replica did something new: it started the shipped program and ran it all the way into its main loop, with the display’s once-per-frame interrupt ticking along as it should. Two fixes got it there. The first was a polarity correction. The datasheet says the bit that switches that interrupt on is active-low, which is the opposite of what any NES programmer’s fingers expect, and the replica had it the wrong way around. (The notes record that one of the polarity choices tried along the way hung the entire run until its instruction budget expired, which is a polite way of saying it sat there doing nothing.) The second fix was a pin on the board. A configuration pin decides which of two places in the flash the processor sees at the very top of its memory, which is where the start-up pointer lives. The datasheet describes the pin, the board decides what it is wired to, and until that day my replica had simply been guessing.

The rest of that day was a pile of commits that read like a long exhale. One stopped citing the VT03 vendor material as evidence about the VT18, which finally mopped up the wrong-chip detour from Part 2. One recorded the dump’s SHA-256 fingerprint. One tied every run of the emulator to a single designated 16 MiB image, so nobody, me included, could test against the wrong file by accident. By mid-afternoon a commit announced that the replica could boot the shipped image and drive its menu. A couple of hours later came a switch to force the LCD panel on, clearly labeled as a hack and strictly opt-in, and then a write-up of the interrupt routine, which turned out to contain the menu’s sound engine and a little counter that keeps rolling over to produce random-looking numbers.

Two minutes after that came the number I’d have framed: 24.3 million instructions of the real program, run in the replica with no faults and not one value in the whole run that came from nowhere. Keep that in mind. It was true, and it meant less than it sounded like it did.

The next day a small script landed that wraps the raw 16 MiB dump in a standard NES header, the same way every time. It doesn’t make the file any easier for NES tools to understand, but it gives them something they will agree to open.

### Which game is this, exactly?

Over the following days the work fanned out. On October 20th the notes followed a menu choice through the table the menu program uses to look up where each game lives, and a diagnosis commit looked at what happens when the program uploads data for the video chip. The video code got repairs too: how the chip composes its palette entries from the datasheet’s documented layout, how its display addresses are routed, how its extra background banks behave. My own commit messages that day include “finally results” and “finally results2,” which tells you the mood.

October 21st brought the chip’s own control registers into focus. A note catalogued the groups of registers inside the cartridge’s custom circuitry, the ones the menu pokes to ask for a particular game, and named two things still standing between the menu and a working display. By the evening those registers were modeled in the replica and pinned down with a test.

Around then a name starts turning up in the commit history: Fairy’s Treasure. It is one of the games on the board, and it was the one my emulator kept landing in. On October 20th a docs commit was titled “separate golden Fairy’s Treasure render from runtime stage evidence.” Decoded, that says a nice-looking picture of the game and proof that the program had actually got there under its own power were two different things. I would love to say I took the hint. The history suggests it took a while to land.

### Eighteen commits and a tour of the flash

On the 22nd we tried a different tactic. If we couldn’t be sure what the program would draw, maybe we could go and look. In about eighty minutes that morning, eighteen commits built a bounded crawler that wanders through the 16 megabytes, picks out stretches of data that are structured like background screens, ranks them by how convincing they look, and renders them as pictures. It came with unit tests, a check so it wouldn’t overwrite its own output, an automated test job, and a focused diagnostic for the main menu. It was a good idea and a good tool. It was also a demonstration of how quickly an AI coding assistant can generate something that looks like progress.

Two days later the repository had piled up so many notes that October 24th became a cleanup day, with a run of commits all titled some variation of “Remove superseded Markdown after consolidation,” plus a runbook for resolving the chip’s bank switching and a note recording what to do about the side branches the assistants had been working on. Housekeeping, in other words, again. It would not be the last time.

### Mostly the same, part two

On October 25th a commit restored what it called the authoritative flash image, and the notes finally explained what “mostly the same” had meant back in Part 4. The restored image and the one from mid-October differ in only the first 13 bytes of the file. Not 13 kilobytes. Thirteen bytes, right at the start. Reports written on October 11th to 13th had used an older fingerprint still, one beginning a669293d, so any conclusion in them that leans on specific bytes was marked as not to be carried forward. The image I called canonical on October 14th, in other words, was not the final one either.

I can’t tell you from the notes why those thirteen bytes differ. The commits record that they do, not how it happened, and by then the project had learned to write sentences like that one on purpose.

Over those same days another branch of notes took apart the menu’s background music, a tune the notes call the Riverside theme. A pleasant side quest, and a sign that the menu was far enough along for us to start caring about its soundtrack.

### The wrong menu

The big document of that week was a findings file about cold boot, which grew past fifteen hundred lines. Its conclusion, as of October 25th, was both good and disappointing. Starting from power-on and running live through the emulated processor and video chip, the program reached a stable idle loop and drew a screen. But the screen was the wide game list, not the six-category menu I was expecting. The notes explained that by deciding the category menu is a state you reach by navigating: press the console’s reset button to step back from a game to the submenu, press it again to land on the category menu. Nothing at power-on puts you there.

Two more findings came out of that file. The idle loop can’t be left without a controller press, on either port, even after its timeout runs out. And the earlier failure to draw anything at all had been traced to a stored copy of the display-enable setting that was being cleared before the program wrote the real one, an ordering problem the replica had been getting wrong.

If you open that file today, the first thing you meet is a header that reads like a confession: do not accept self-made guesses as hardware facts, check the datasheet first, and treat any menu location or entry point as unknown unless reproducible evidence says otherwise. Scattered through the rest are banners reading “RETIRED CONFIGURATION” and “RETIRED CLAIM,” most of which were added later, during the cleanup. Which brings me to the cleanup.

### The first picture I believed

October 28th was the turning point, though I didn’t know it. Evening commits modeled the console’s direct joystick inputs as active-low, meaning a pressed button pulls its pin low, and found that a control bit everyone had assumed gated a pair of the chip’s registers didn’t gate them at all. One report that night bundled the findings under a title ending with the words “first genuine render.”

I like that phrase. “Genuine” is a revealing thing to put in a commit message. If this is the first genuine render, what were the previous ones?

### The twenty-ninth

The 29th started quietly. In the morning, two commits removed speculative start-up profiles and guessed boot defaults from the emulator and added an evidence policy for reset vectors across all the notes. By early afternoon, six side branches that assistants had been working on were merged within about twenty minutes. Then came a run of roughly thirty commits in under an hour, with titles like these:

- “Fix emulator boot policy and remove unsupported startup overrides”
- “Withdraw unsupported menu-location claims from VT18 docs”
- “Retire tests that assert unsupported forced-boot success”

What was being removed? Over three weeks the emulator had grown options for choosing where to start: alternate start-up addresses, inferred defaults, forced configurations. Each had been added to get past one more blocker on the way to a picture, and each made the picture a little less believable. Give an emulator a dial for where to begin and it will show you almost anything you ask for. If I read the history right, the thing it most often showed us was Fairy’s Treasure.

At 5:56 that evening, Berlin time, I committed a change of my own with the message “cleaning up all the bullshit that landed us in fairy’s treasure.” I haven’t edited it for this post. Ninety minutes later came another one, titled simply “clean slate.”

The instruction file for the AI assistants was rewritten as a rulebook. Production start-up comes from a fixed location in the flash, physical address 0x17FFFC. Never invent a hardware setting just to reach a screen you prefer. Read the datasheet first, and where it’s silent, write UNKNOWN. And my favorite: a run that hits its instruction budget, avoids a crash, or renders a title “is not proof of a correct cold boot.” That one describes my October 18th victory lap exactly, and it stung. Every claim also gets a label: documented, observed, inferred, hypothesis, unknown or historical.

The code changes followed the same logic. The emulator now picks its start-up pointer from the pin on the board, maps only the 4 KiB of working memory the chip actually has, leaves that memory uninitialized the way real silicon is at power-on, and stops with an error if the program reads a byte nobody wrote. That is the enforced version of the “no value from nowhere” check from October 18th, which until then had been done by hand. The notes got the same treatment: the speculative research narrative was swapped for a single definitive description of the chip’s memory layout and start-up behavior.

Late that evening the button handling got a final tweak: the replica now defaults to reading the buttons as parallel active-low inputs. A caution on that one. The chip has other ways of reading buttons, and this was the replica’s chosen default, not a discovery.

### Loose ends and a fresh start

The last two days of October added a few finishing touches: pinning down the interrupt’s edge behavior, and a diagnostic mode that stops on a break instruction and logs every bank-switch write. On November 1st came a budget measured in emulated frames instead of instructions, a small probe script, and the dump sanity checker from Part 1, the one that looks for crossed address lines, swapped byte lanes and nonsense where the chip looks first at power-up.

Then the emulator and its tools moved into a fresh repository, whose first commit is titled “Initial import of GB\_EMU workspace.” It carried a short document I’d now call the constitution: 4 KiB of working memory at the bottom of the address space, uninitialized and never fabricated; one pin choosing which of two flash locations, 0x07E000 or 0x17E000, shows up as the top 8 KiB of memory where the start-up pointer lives; the interrupt enable is active-low, per page 37 of the datasheet; and the evidence rules. What it did not carry were the guesses.

That fresh repository is where Part 6 picks up. Two months of history stay behind in the old one, along with a lot of pictures that didn’t mean what we thought they meant. What came with me was an emulator that is allowed to say “unknown,” which turned out to be a much more useful property than I would have guessed back in September.

## Part 6: 240 games, one chip nobody can emulate

There is a certain kind of consumer electronics that seems to exist mainly to be taken apart. You know the type. A plug-and-play console, or a cartridge the size of a paperback, with “240 in 1” printed on it in a font that was last fashionable in 1994. It costs less than a single genuine game used to, and inside there is usually a black blob of epoxy, a few passives, and one flash memory chip holding every game on the menu. Most people play it for an afternoon and put it in a drawer. A smaller group of us look at the board and think: I wonder what it would take to put *my* games on this.

This is the story of finding out. It took seven weeks, a little over six hundred commits, one unreasonable number of black screens, and at least one datasheet that turned out to be telling a story the silicon didn’t agree with. I’m going to tell it in six parts, in order, hiccups included. If you’ve ever flashed something, watched it do absolutely nothing, and then stood there holding a soldering iron and questioning your life choices, you will feel right at home.

### The board, the chip, and the goal

The board in question is built around a chip called the VT18. It belongs to a big family of “NES-on-a-chip” designs: single pieces of silicon that contain a 6502-style processor, a picture unit and a sound unit that behave a lot like the ones in Nintendo’s 8-bit console, all squeezed into one package so that a manufacturer can build a game machine for pocket change. The VT18 is a bit more ambitious than the original. It has more colours available, a more flexible way of swapping chunks of game data in and out of the processor’s view, and a few extra tricks that the original console never had. The firmware on this particular board is a menu with six categories, each opening onto a list of games, and the whole thing lives in a single sixteen-megabyte flash chip.

My goal was simple to state and, as it turned out, hard to do. I wanted the same board to run a different set of games, picked by me, behind a boot screen I designed and a menu I laid out myself, with a music theme of my choosing. No hardware changes beyond swapping what’s in the flash chip.

The catch is that the flash chip is soldered down. To reprogram it I have to take it off the board, put it in a programmer (a Raspberry Pi doing flash-programmer duty in my case), write the image, verify it by reading it back, and solder the thing back on. Then I find out whether it worked. A fine-pitch chip tolerates this treatment for a while, and then one day it doesn’t. So whatever I did, I could not afford to develop the way I’d normally develop, which is to change one thing, flash, look, repeat.

That constraint ended up shaping the entire project. If I could not experiment on the real board, I needed a stand-in good enough to experiment on instead: a software replica of this one specific machine, accurate enough that an image which worked in the replica would work in real life. I’d flash only when I was confident.

I did have one very good thing going for me. I had a complete dump of the original sixteen megabytes, and that image, by definition, works on the real hardware. Every one of its games runs correctly on the real chip. So any rule in my replica that breaks even one of those games is wrong, and any rule the whole collection agrees with is at least plausible. The stock firmware became my answer key.

### Nobody has done this before (or at least nobody wrote it down)

The first commit in the repository is dated November 1st and is titled, with great restraint, “Initial import of workspace.” The project clearly existed in some form before it had version control, and the repository’s name still carries a fossil of whatever I was calling it then. The second commit begins teaching the replica about the chip’s video registers. By the end of that week the commit messages degrade into a numbered series of a single, deliberately unpleasant word, which tells you what mood I was in.

The obvious first move was to check whether anyone had already built an emulator for this chip. Someone has done wonderful work on a related family, and I read through it carefully. The verdict is recorded in a commit from November 7th: it covers the older chip in the family, and has no support for the VT18. So there was nothing to borrow. The chip’s datasheet, fifty-nine pages of it, became the main reference, and I started implementing what it said, one register at a time.

A datasheet is a wonderful thing right up until you try to run real code against it. It tells you how the chip is *supposed* to behave. The firmware tells you how the chip *does* behave, and it turned out those two documents were not always on speaking terms. Over the following weeks I started labelling every fact in my notes by how I knew it: printed in the datasheet, proven by the stock game collection, a reasonable inference, or flat-out undetermined. That habit felt like bureaucracy at the time. It turned out to be the only thing that kept me honest later.

### The menu that wouldn’t start a game

Here is the first big problem. Running a single game is the easy part: load its data, point the processor at the start, go. But the real board never does that. The firmware shows its menu, you pick a game, and the menu code has to prepare the chip to run something else entirely. It has to tell the chip which two-megabyte region of flash holds the chosen game, set up the windows through which the processor sees that game’s code and graphics, copy a small helper program into the chip’s own RAM, and jump. None of that is written down anywhere. There is a catalogue in the flash, a twelve-byte record per game describing where it lives, and that was the first thing I could decode with confidence. How the menu *used* those records was a puzzle.

For about two weeks, my replica could not get itself from power-on, through the menu, into a running game. I put several AI coding agents to work on the problem in parallel, each with a narrow question, and had them record their findings in the repository. Their commits are all prefixed “AI:” and read like dispatches from a very thorough, very literal research team: “record absent signature producer”, “lock external prerequisites with regressions”, “no executable menu image”. At one point a commit announces that a search for the code behind the six-category main screen came back negative and recommends stopping. A few days later another one reports that the screen builder had been found after all, with its hand-off to the game still blocked. If you’re hoping for a clean eureka, the log is not going to give you one. It’s a slow tightening of the net.

Two discoveries from this stretch mattered more than the rest.

**The processor knows more instructions than the datasheet admits.** The datasheet prints a table of every instruction the CPU understands. The firmware uses eleven that are not in the table, and they happen to be the sort of conveniences that appeared in later versions of the 6502: increment the accumulator directly, push the index register, a couple of extra ways to test bits. My replica had been faithfully refusing to execute them and dying on contact. Adding them removed one wall after another, though each fix revealed the next wall behind it.

**Some of the code is scrambled on purpose.** On November 13th, late in the evening, a commit titled “establish 240-menu opcode-fetch transform” landed, and it explains a lot. Looking at the firmware’s machine code with an ordinary disassembler produces nonsense for large stretches. The reason is that the chip can be told to swap two of the bits in every instruction byte it fetches, so the code sits in flash in a lightly encrypted form, and a control register on the chip switches the descrambler on and off. (The data isn’t scrambled, only the instructions.) It’s the sort of trick that stops casual copying and, incidentally, wrecks the afternoon of anyone writing an emulator. The menu turns the scrambling on and off at different points, and some of the games expect it one way and some the other. My emulator had to learn when to flip each switch, and, more subtly, it had to flip it at the right *instant* relative to the instruction stream, or the next few bytes would be read the wrong way.

Once that was understood, things started falling quickly. By midday on November 14th the log contains the line I had been working toward for two weeks: the real, unmodified firmware, running inside my replica, showed its menu, accepted a selection, and handed control over to a game called CURLY MONKEY2. (The stock menu is full of titles like that. Others include TACTFUL MONKEY, HURRY BURRY and PONG PONG, a collection of names that sound like they were produced by a copywriter with a thesaurus and a deadline.)

It was the first time the replica had done what the real board does, end to end. I did not yet know how many things it was still getting wrong. I had a rough idea there were some. I had no idea there were that many.

In Part 7, the replica grows up, learns to run all 240 games, gets rewritten in a faster language, and then gets handed a custom menu to chew on, which is when the first real flash happens, and I get my first look at what a completely dead display looks like.

## Part 7: Building a console that only exists in software

When we left off, the replica could do one trick: boot the real firmware, show the menu, and launch one game. That’s a proof of concept. What I needed was a machine that could do it for all two hundred and forty entries on the menu, and do it *correctly*, because the entire plan hinged on trusting the replica’s verdict later.

The next five weeks of the repository are, honestly, one long loop. The commit messages even number the iterations: “Round 3”, “Round 12”, “Round 44.1”. Each round went the same way. Run every game for a while, take screenshots, find the ones that crash or look wrong, work out why, fix the replica, and write down what was learned. It is not glamorous. It is, however, how you teach a program to be a piece of hardware you cannot open up and probe.

### The grind

The early rounds were about plain survival. In the first sample of twenty-four titles, twenty-two launched from the menu. A day later all twenty-four did. By the third week of November there was a window you could actually play in, with keyboard input and sound, and a menu theme that sounded vaguely like the real thing. By the 21st there was a census: run the full collection, six hundred frames each, and count the crashes. (Zero, which should have made me suspicious, and the later chapters of this story are in part about *why* zero crashes in an emulator is such a weak claim.)

That census also produced a small surprise. The menu advertises 240 games. The number of distinct, launchable programs in the flash turns out to be 235. I will leave it to the reader to decide how they feel about being sold five games that don’t exist.

To keep myself honest I leaned on a second opinion. Nearly all of these games started life as ordinary NES cartridges, so a well-known, mature NES emulator can run the same game and I can compare screenshots side by side. That turned up a steady trickle of fixes. A handful of games read their controller with the opposite polarity from the rest. Several draw a status bar at the top or bottom of the screen by changing the scroll position partway down the picture, and my replica was getting the timing slightly wrong. One game, Punch-Out, depends on special bank-switching hardware that none of the others use. And a block-dropping game that I will politely call a famous Russian puzzler rendered garbage until I discovered that its memory-mapping chip has a little-known quirk when it is reset. Tiny things, each one, and each one was a day.

Not all of the problems were bugs in the replica. Some games only run correctly if the replica behaves *differently* from a real NES, and the way you find that out is by making a change and watching a different set of games break.

### The datasheet argues back

This is where the labelling habit I mentioned earlier started to pay for itself. Several times, the datasheet said one thing and the stock firmware flatly contradicted it, and since the firmware is the thing that works on real hardware, the firmware wins.

- The datasheet says one value of the interrupt-enable bit turns on the “screen finished drawing” signal. Every single game does the opposite.
- The datasheet says the chip fetches its interrupt vectors from RAM when a certain bit is set. The games only work if you ignore that and keep using the vectors in ROM.
- The vertical-blank flag, the bit a game polls to find out whether the picture is currently being drawn, is *not* cleared when you read it, unlike on a real NES. One game (TACTFUL MONKEY, naturally) is the sole witness to that and looks completely broken if you get it wrong.
- On a real NES, copying sprite data into the picture unit freezes the processor for about five hundred cycles. On this chip, apparently, it is free. Sixty-eight games change their behaviour if you charge the cost.
- The processor runs at about 1.8 MHz, but five of the games switch the chip into a faster, 5 MHz mode on their own. Force the fast mode for everyone and a game called PATHWAY stops responding.

And then there was the matter of the single sprite-hit test that only a game of Chinese checkers cares about, which I mention because I find it delightful that one of the most obscure details of the hardware has exactly one witness in the entire collection, and it’s a board game.

A fact like “a Chinese checkers game depends on this” is the kind of thing that lands in my notes with the label *proven by the stock collection*. Everything the games did not exercise got a different label: *printed in the datasheet, never seen working*, or *undetermined*. That second pile is the dangerous one, and I’ll keep coming back to it.

### Too slow, so start over

At this point the replica was written in Python with some of the hot loops compiled. It ran at about fourteen frames per second, a quarter of real time. Tuning got it to somewhere above a hundred in the best case, but running the whole collection still took twenty-one minutes, and I was running the whole collection a lot.

So on November 26th a new commit appears: a native C++ port, starting with the processor core and its tests, then the picture unit, the sound, the timers, input, a window. Within a day the new version was cross-checked against the old one across 235 titles, frame for frame. Within a week the Python version was deleted from the repository, with a commit that is as satisfying as any I’ve ever made, and what was left was a single emulator for a single machine.

That last part ended up being a design decision with real consequences. In early December the commits begin to talk about a “frozen” model. I stripped out all the options, the profiles and switches that let the emulator pretend to be slightly different machines for debugging. One machine. One set of rules. Any change had to keep every one of the 240 stock games looking identical, pixel for pixel, unless I could show that the change fixed a real discrepancy. If you’ve ever caught yourself “fixing” an emulator by toggling a setting until a game looked right, you’ll see why this mattered. Every option is another way to fool yourself.

There is also a growing list of the things the stock firmware never does. Early December adds an inventory of every hardware register the original ever touches, with the values it writes. A custom image that pokes anything outside that list is stepping off the known map. That list turned out to be a rather good predictor of trouble, though I didn’t yet know how good.

### Meanwhile, my side of the project

All of this was in service of the custom image, and in parallel I had been working on that too. A first proof from November 18th shows the replica running a patched firmware with a replaced menu picture. On the 20th I picked about thirty games from my own collection, a mix that includes Alien 3, Batman, Bomberman, Castlevania, Mega Man, Metroid and both the first and third Super Mario Bros. Some are straightforward, and some, as we’ll see, are going to ruin my week.

The boot screen and menu art turned out to be their own engineering project. The chip builds its pictures out of 8-by-8-pixel tiles, and each half of the screen can reference only 256 distinct tile patterns. A typical photograph or illustration needs more than twice that many, so the art has to be approximated: a fitting algorithm picks the 256 compromise tiles per half that make the picture look least wrong, and the palette gets squeezed into the chip’s colour space on top. My notes record the measured error and the cheerful conclusion that an exact reproduction is mathematically impossible with this hardware. It still ended up looking good.

It also fought back in a very physical way. An early experiment blanked out the original menu graphics to make room for mine, and promptly destroyed the game icons and the little hand cursor in the submenus, because those live in flash too. Restoring them fixed the icons. A hard-coded value in one of my patches then quietly corrupted the cursor sprites until I made it copy the original value instead. The replica caught both. That is, at last, the replica earning its keep.

The menu music was the other fun piece. I wanted a custom theme, and the chip does have a digital sample player, which the stock firmware uses in only one or two places. Making it play something reliably took a few evenings, one of which was lost to a single control bit that has to be set before any sound comes out.

### The staircase, and the first flash

By December 9th I had an image I liked: my games, my boot screen, my menu, my theme. I also had a nagging sense that a big-bang change from “stock” to “everything custom” was a bad idea, so I built a tool that creates a staircase of images between the two. Step one is almost stock. Each following step adds exactly one custom feature. A pair of automated checks compare any image against the stock reference: one runs it frame by frame and looks for unexplained differences, and the other boots the same games in both and demands identical gameplay screens.

Those checks were useful and, in hindsight, a little dangerous, because they gave me exactly the kind of confidence I wanted. The full custom image sailed through the emulator. I soldered the chip back onto the board.

The display stayed black. The speaker stayed silent. Nothing. Not a flicker, not a click.

To make sure I wasn’t crazy, I flashed the original firmware back onto the chip. It worked flawlessly, which was a relief for about half a second, because it eliminated the board, the chip, my solder joints and the programmer in one go and left only one suspect: my image.

A commit later that day is titled, with a sort of weary precision, “hack.bin without theme, blink or bulk erase”. That first image had been doing three things the original never did. It carried a big digital music sample (about 830 kilobytes) along with code to play it from the screen-refresh interrupt. It had a patch to make the menu’s “PRESS START” text blink. And, in a fit of tidiness, it had filled about five megabytes of unused flash with a repeating filler pattern instead of the erased state. Each of those was a reasonable idea, and none of them was something the real firmware ever did. I took all three back out and never learned which one had been the culprit. I only knew the stripped-down image was now close enough to stock that the next flash had a chance.

It did. In Part 8: the menu comes up, and then everything else goes dark.

## Part 8: The menu works. The games don’t.

There is a particular kind of joy in seeing your own artwork light up on real hardware for the first time. I got to enjoy it for roughly as long as it takes to press a button.

The stripped-down image went on the chip, the chip went back on the board, and this time the screen woke up. My boot picture appeared. Then my menu, with my game list, cursor and all. It had survived the trip from the emulator to silicon. I picked the first game on the list, Alien 3, and pressed start.

The screen went black. The speaker went silent. Pressing reset dropped me back at the menu, as though nothing had happened.

If you’ve never debugged an embedded system through the medium of a black rectangle, I should explain that this is among the least informative failure modes in electronics. The board is not telling you *anything*. It is not crashing in an interesting way. It is simply declining to participate.

### What does the original do that mine doesn’t?

The moment a game is selected, the menu hands the chip over to that game, and that hand-off is the exact thing my custom image had to reproduce on its own. The stock firmware has a tidy routine for it. It copies a small helper program into the chip’s RAM, and that helper writes a particular sequence of values into the chip’s control registers, zeroes a page of memory, flips the opcode scrambler off, and then jumps to the start of the game, which then runs its own preamble to finish setting things up.

My version of that routine did the same job a different way. I’d written it to handle my selection of games, and it passed every test in the emulator. On the board, it produced a black screen. So the diagnosis began, and it went on for most of three days.

The first notes, written on December 10th, are a careful static comparison of the stock routine against mine. It’s a long list. The most interesting item is that the original writes to two control registers that, as far as I could tell, appear nowhere in the datasheet. The firmware pokes them on every single launch, and my emulator didn’t model them at all, so if I’d skipped them, the emulator would never have told me. I added them to my routine. Black screen.

Then I measured the original’s timing. Between its last bank-switch write and the jump into the game, the stock routine spends about 2,660 cycles. Mine spent nineteen. When I looked closer, 96 percent of the stock’s delay is a loop zeroing a 256-byte page of memory, which is not a delay at all but a *requirement*: the game gets entered with that page of RAM clean. My routine could not do that, because my own launch code lived in that very page. So I moved things around, added the clearing, and flashed another image. Black screen.

Along the way I tried two clever shortcuts in the emulator, both of which I had to withdraw. One reordered the instruction-scrambler switch to match the stock routine. In the emulator it broke every launch, because my helper code was stored unscrambled while the original’s is stored pre-scrambled, and flipping the switch in the “stock” position meant the processor read my last few instructions wrongly. The other dropped a few writes that reset the scanline timer, to free up space. In the emulator it broke Alien 3 immediately, but left Batman alone, which was a nicely clean experiment. (Batman doesn’t use that timer. Alien 3 does.)

At some point it became clear that I was making a different mistake: I was fixing things in the order in which I thought of them. So from December 11th the repository starts to keep a ledger of every hardware test, what exactly I flashed, what I saw and what I heard, so that the replica’s predictions could be graded against reality instead of quietly tuned to match it.

### Is it every game, or just the games I tried?

Here I should admit that my entire hardware evidence at this point was two games. Alien 3 uses a fairly demanding type of bank-switching hardware, and Bomberman a very simple one. Both black. That was actually useful: if even the simplest game fails, the problem is something every game shares, not a quirk of one title’s hardware.

There is also one lovely non-clue in the notes. If the menu cannot work out which game you chose, it quietly falls back to the first game on the list. And the first game on my list is Alien 3. So a symptom of “everything launches Alien 3” can mean a perfectly good hand-off with a broken selection. I filed that thought away. It would come back with interest.

One by one, other suspects went on the list. Maybe the problem was that I’d used several of the chip’s two-megabyte flash regions and the original keeps games close together. I built an image that put one game entirely in the first region. Maybe the stock firmware had a different way of entering games than I thought. I wrote a plan to run my games through the stock helper routine byte for byte. Meanwhile, on the side, I spent an evening making six variants of the boot picture, because if you’re going to wait for the soldering iron to heat up, you might as well be productive.

The big research note from the 11th ranks five remaining suspects. It reads rather like a lineup of possible culprits in a detective novel. The loader page has no interrupt handlers, so a stray interrupt would fall into a loop that never ends. My code writes to RAM above the first 2 KiB, and the datasheet says there are 4 KiB so that should be fine, but it’s cheap to check. My launch code sets a bunch of graphics registers that the stock helper never touches. Raw NES games lack the little preamble the stock games begin with. And the layout of my games across flash regions might not match anything the stock ever uses.

Notice the second suspect. The note actually says the datasheet is explicit, so the odds are low. I’d like you to remember that line.

### One flash, many answers

Flashing is expensive. A suspect list of five is a problem when each test costs a desoldering session. So instead of testing suspects one at a time, the plan for the next image was to test all of them at once.

The image would contain my whole game library, but it would also contain a matrix of experimental menu entries. Several copies of the same simple game, each launched through a different variant of the routine. A stock game launched through my routine as a control. A fixed-up version of the loader with interrupt handlers. And, because I have a soft spot for the absurd, a built-in self-test routine and a set of audio breadcrumbs. As the launch code ran, it would play short tones at each stage, so that if it died, the last tone heard would tell me how far it had got. When even a black screen won’t talk, a speaker will.

On December 12th this image was flashed and verified by reading the chip back twice and comparing the two dumps. Then I pressed the buttons.

And here, at last, is where the story turns.

### The scoreboard

| Game | What it needs | Result on the board |
| --- | --- | --- |
| Alien 3, Batman, Super Mario Bros. 3 | advanced bank switching, no translation code | **Works** |
| Bomberman, Super Mario Bros. | simple bank switching | **Works** |
| Every one of the Bomberman experiment rows | the variants of my launch routine | **All work** |
| Castlevania | needs translation code | Boots, tiles garbled, no sound |
| Mega Man, Metroid, Contra, Battle Chess, Bionic Commando, Solar Wars | need translation code | Black |
| A stock game through my routine | control | Crashes back to the menu |

I want to stress how much this table changed the picture. For the first time, custom games ran on the real board. Alien 3, the game that had been black for two days, ran. Every variant of the Bomberman launch worked, including the “unfixed” original routine that had been black for a day, which means that most of the elaborate differences I’d spent three days on were irrelevant.

What the working games had in common was that I’d arranged for them to *skip* one step: copying a block of translation code into the RAM. That code exists because many NES games use unusual bank-switching hardware that this chip doesn’t have, so a small piece of helper code intercepts each game’s bank-switching commands and converts them into the chip’s own commands. Games with simple or chip-compatible bank switching didn’t need it. Every game that did need it failed.

There was a good deal of low comedy in the test results, too. The row that was meant to test Bomberman in the first flash region turned out to be, because of a bug in my build script, Lode Runner. It worked, which was useful to know, but not what I’d asked. The stock game launched through my routine crashed back to the menu, which I never fully explained. And the self-test routine produced exactly five beeps, which would take me several days to decode properly.

The image the chip was now holding was, in short, a hardware record of the translation code failing. The chip got desoldered again. On to the translation code, and to the question that would eat the next week: why did it fail?

In Part 9, I learn to listen to a circuit board, and then immediately misinterpret what it tells me.

## Part 9: Listening to the board, and the game where everything is Alien 3

A black screen won’t talk to you. A speaker will, if you ask nicely.

The diagnostic image from the last chapter had a built-in self-test: a short program that ran a handful of checks on the board’s memory and flash, and reported each result as a beep. I recorded the beeps with a phone held next to the speaker, because that’s the sort of laboratory I have, and handed the recording over for analysis.

### Five beeps and a wrong conclusion

The recording contains five beeps. The test design was simple: a loud beep means pass, a quiet one means fail. The decoded pattern came back as loud, quiet, quiet, loud, loud.

The first beep belonged to the RAM test, and it said pass. That test was designed to find out whether the upper half of the chip’s memory was really separate from the lower half, or just a mirror of it. A pass meant they were separate. That was a relief, because my game-translation code lived up there, and it meant the datasheet’s promise of 4 KiB of RAM was real. I recorded this in the repository as a hardware refutation of the mirror theory, and I moved on.

Please file that away next to the other warning flag from Part 8. I’ll come back to it.

What I moved on to was the translation code. This is the helper code that converts a game’s own bank-switching commands into commands the VT18 understands, and the most obvious thing about the hardware matrix was that it was the common factor among the failures. Over the evening of December 12th the commit log fills up with repairs, one mapper family at a time. The first fix: the code that handled one popular family of games treated every game as though it began at the start of flash, when my packing script had put each game at a different offset. Of course it garbled Castlevania. It was pointing at somebody else’s data. I fixed that, and then I fixed the same mistake in the others.

There is a satisfying little comedy in the middle of this. Earlier that day, an analysis had suggested that this translation code might not be reachable at all. At 11:53 a commit message reads, in full, “correct the shim conclusion: 2847 baked-in calls make them live.” Someone had counted. There were 2,847 places in the game code that jump into the translation helper. It was about as dead as a power plant.

### Everything is Alien 3

By December 13th I had a new image. It carried the repaired translation code, a refreshed menu with new art, shortened game titles so they’d fit the screen (my favourites are RVRCTYRANSOM and CPTN TUBASA), and an expanded set of self-tests available from the menu. The emulator was happy. I desoldered, flashed, read the chip back (a little after eleven on the night of the 13th), soldered it back in, and the next day played the first of the new rows.

It launched Alien 3.

So did the second row. And the third. I worked down the list: every single game on the menu, and every one of the diagnostic self-tests, started Alien 3.

Once I stopped swearing, I remembered the little non-clue from Part 8: when the menu can’t work out which entry you picked, it silently falls back to the first game on the list. So the hand-off wasn’t failing. The *selection* was.

What followed was a few days that I am not proud of. I re-based the new image on the older chain that I knew had worked, and flashed. This time: nothing. A dead display again, the sort of failure that made me say, out loud and in writing, that it looked just like the very first image I’d ever flashed. I fixed the dead boot and flashed again: Alien 3 again, and this time no menu music either. Then I wrote a patch to read the selected row from a different place in the menu’s memory, which I wrote, tested, and then withdrew in the same afternoon because the premise behind it hadn’t been measured. A later attempt: Alien 3.

For three days the board alternated between exactly two failure modes, a dead screen and Alien 3, and every time I fixed something and the emulator agreed with me, the board didn’t.

### A model of the board itself

The afternoon of December 15th is where I changed approach. The emulator had always been built to be a *good NES emulator* running a VT18. I decided that was the wrong goal. What I needed was an emulator of *this one board*, including its faults, and the hardware was telling me, repeatedly, that the board and the datasheet disagreed.

The plan was to model the thing everyone had been treating as a black box: the way the chip talks to memory. That evening’s commits read like a shopping list of questions I should have asked earlier.

- An inventory of every way the processor can reach memory, and what the stock firmware actually does with each one.
- A recorder that logs exactly which RAM addresses the original firmware ever reads or writes, so I’d know what the real, proven-working footprint is.
- A family of competing hypotheses for how the upper half of the RAM might behave: genuinely independent, a plain mirror of the lower half, or a mirror that depends on what kind of access is made.
- A model of the actual flash chip, including its command protocol and access timing, because maybe the problem was reading the flash too fast.
- And a simulator for stuck or shorted flash pins, with a table of which wiring fault produces which symptom. This one was personal. A bad solder joint on one flash address line makes half of the chip’s contents show up as a copy of the other half, and a menu that launches the same game every time is exactly what I’d expect that to look like. I had verified the flash contents by reading the chip back in the programmer, but that proves the chip is right, not that the board talks to it correctly.

The hypothesis list was only half of it. The other half was a discipline: before each new flash, I wrote down in a file what each hypothesis predicted I would hear and see. Once the result came in, nobody, including me, could go back and reshape a theory to fit. It is an excellent way to feel humble. It is also the only way I know to avoid fooling yourself when your experiments cost a soldering session each.

### Moving house

The leading theory, by the 15th, was uncomfortable. It went: the games’ hand-off keeps its state, among other things the number of the game you selected, in the upper half of the chip’s RAM. If that half is not really independent, then something else overwrites that number, it reads as zero, and zero is Alien 3.

It was easy to test, because the fix was easy to build. For the next image, I moved everything below the halfway line. The selection number, the launch parameters, the helper code, the state of the translation routines: all of it went into the lower half of the RAM, where the stock firmware demonstrably lives. I added a new batch of diagnostics: a more careful memory test, with tones at the start and end of each launch stage. This time the tones were counted rather than measured: one tone for pass, two for fail, all at the same volume, because by now I had learned not to trust the loudness of anything recorded on a phone.

That image was flashed on the 16th and read back twice to confirm. (A third readback differed from the other two by a single pair of bytes, which the notes label “transient”.) On the evening of the 16th, results arrived.

### The results are in

They were mixed, in the way that real results often are.

**The Alien 3 bug was gone.** With everything below the halfway line, Alien 3, Batman, Bomberman, both of the Super Marios and Solar Wars each launched *themselves*, every Bomberman control variant worked, and the fault was confirmed to be what I’d feared: upper RAM was not behaving as an independent memory.

**The pre-registered theory that said it might depend on context was dead.** I’d predicted a pass on one of the new tests, and the hardware gave a fail. I did not adjust the theory. It stayed falsified in the file, with a date next to it.

**The loud-and-quiet decode from four days earlier was withdrawn.** The count-coded tones, analysed by their pitch rather than their volume, gave a fail on the very test I’d previously recorded as a pass. The loudness had been distorted by the phone’s audio compression, exactly as I should have feared. The RAM theory I had “refuted by hardware” on the evening of the 12th had been right all along.

There were also a few bugs in the diagnostics themselves, which seems fair. Most of the new tones were silent because the code wrote the note before turning the sound channel on, and one of the self-tests overwrote another’s memory, so the second test’s results were garbage. Both were fixed and both got automated checks to make sure it couldn’t happen again.

A good share of the board’s remaining games still didn’t work. But for the first time in a week, I understood why *some* of them didn’t, and that was enough.

In Part 10, the datasheet and the board have it out. The board wins.

## Part 10: The memory that wasn’t there

By the evening of December 16th I knew one thing for certain and suspected several others. The certain thing: the datasheet had lied to me, or at least told me something the board refused to honour. Over the next three days it turned out that the datasheet and the board disagreed about more than one kind of memory, and in each case the board was right.

### Half a RAM

The chip is supposed to have 4 KiB of working RAM. The datasheet says so twice, once in the block diagram and once in the memory map. The stock firmware happily lives in the lower half of it. What I could now show, with tones counted rather than measured, was that on this board the upper half is not a separate memory. Write something to the top half, and it shows up in the bottom half, scribbling over whatever lived there.

Whether that’s a quirk of the chip or of how this particular board is wired, I can’t say, and I stopped trying to find out. For engineering purposes the working RAM is 2 KiB. Everything I’d built so far, the helper code, the tables, the launch state and the translation routines, had been spread across 4 KiB, and that’s the whole reason the emulator kept telling me everything was fine. The emulator believed the datasheet.

This also reframed the whole black-screen saga from the previous chapters. The reason a pile of games worked on December 12th was that I’d arranged for them to skip the step that copied all that helper code up into the top half of the RAM. The reason the others failed wasn’t only that my translation code had bugs. At least in part, it was that the translation code lived somewhere that didn’t exist.

### A change of goal

At 1:22 in the morning on the 17th, I changed the brief. I’d been spending nearly seven weeks working out how this chip behaves. I did not, strictly, want to know how this chip behaves. I wanted to play Castlevania.

The new instruction was blunt: the aim is not reverse engineering, it’s getting the games to work. If it’s possible to build a ROM that just works, build it. If not, take the best shot, and put diagnostic experiments at the very end of the menu behind the regular games, so that one flash would either give me a playable machine or answer the remaining questions. Which, in retrospect, is the instruction I should have given on day one.

The new image, assembled from the lessons of the last two weeks, had every launch routine below the halfway line, the games that had been proven to work, the repaired translation code, and a few experimental rows at the very end. It was flashed on the 17th.

### Games that bring their own graphics memory

Now I need to explain a thing about the NES, because it’s the knot at the centre of the rest of this story.

NES games store their graphics (the tile patterns that make up every sprite and background) in one of two ways. Most cartridges contain the tiles in a read-only memory chip, permanently. The picture unit reads them from there. Some cartridges, however, have no graphics ROM at all. Instead they carry a small chunk of RAM, and the game *draws its own tiles into that RAM* while it starts up, and whenever it needs a new set. That’s cheaper, and it lets the game swap its graphics on the fly, so you’ll find it in some of the most beloved games of the era: Castlevania, Mega Man, Metroid, Metal Gear, Bionic Commando, Battle Chess, Indiana Jones, Maniac Mansion. Eight of the games in my library are of this second kind.

Back in Part 9 I put the garbled tiles on Castlevania down to a translation bug, and it’s now clear that was at most half the story. Here’s the problem: if the console has nowhere to put those tiles, the game will run, the game will play music and the game will look like it’s been rendered by a cat walking across a keyboard.

The obvious fix is to give the game a bit of RAM to write into. The chip’s datasheet describes a mechanism for exactly that: a register can switch the picture unit over to an 8 KiB writable pattern memory sitting on the cartridge side. My emulator implemented it faithfully. In the emulator, those eight games rendered beautifully.

On the board, they came out garbled, or black.

The image flashed on the 17th had a fallback for these games: instead of giving them writable graphics memory, bake one fixed set of tiles into the flash and display that, a frozen snapshot of the graphics at one moment in the game. A title screen could look right. Gameplay could look right. But not both at once, and not the scenes in between. It was a compromise I’d planned to live with.

The results from that image came in over the next couple of days. Eight rows were reported. Mighty Final Fight, Super Mario Bros. 3, Nightshade and Solar Wars: working. Bionic Commando, Mega Man, Indiana Jones and Castlevania: garbled. Roughly what you’d expect, and the first time I’d seen a whole set of custom games behave on the board in a pattern I could understand.

But one thing kept bothering me. The garbled games had looked *fine* in the emulator, and I was running the emulator’s automated checks before every flash. How had the checks passed images that were so obviously wrong on the board?

### The generous emulator

The answer, once I looked, was uncomfortable and also mostly my fault. The emulator was too generous. It gave those games a writable tile memory the board doesn’t have, and so they ran perfectly in simulation. Back on December 12th an option had been added to switch that generosity off, so that the emulator would *refuse* to give games a writable tile memory. With that setting enabled, the emulator reproduced the garbled pictures from the board almost exactly. It had been right there the whole time, as an option nobody ran by default.

On the morning of the 19th I handed my agents a new rule for the repository’s automated checks: every setting that makes the emulator behave like the real hardware’s known faults must be on by default, not an optional extra. The emulator exists to predict what will happen on the board. A prediction tool that has to be talked into pessimism isn’t doing its job.

That same morning, two of my experimental images turned out to pass every automated check while being, in hindsight, guaranteed to fail on the board. Both relied on the generous model of writable graphics. The fix was blunt: any image that depends on that model is now stamped, in capital letters in the report, as *not a candidate for flashing*, and the check refuses to approve it, no matter what flags you pass.

### A footnote on page 28

The other piece of the day was a retraction.

On December 16th, one of the self-tests had reported that the region of the memory map at 6000 hex, the place where a console might expect to find extra RAM on the cartridge, behaved like a real, writable 8 KiB RAM. The tooling took that at face value and built an entire plan on it: if the upper half of the main RAM isn’t usable, move the helper code into the extra RAM. A few games on the menu had already had their translation code relocated that way.

I had told my assistants much the same thing early on: as far as I knew there was no separate SRAM on this board, only the chip’s own internal RAM. But a self-test said otherwise, and for a few days the tooling believed the test over me. Going back to the datasheet, I found a short note on page 28, an erratum, to the effect that when the chip is configured to use its flash in 16-bit mode, the external SRAM is not available. This board uses its flash in 16-bit mode. There is no external RAM. The note had been sitting in the document all along, my test had told me something that seemed to disagree with it, and the test got the benefit of the doubt.

Whatever that self-test had read back, it wasn’t RAM. It might have been open-bus noise, mirrored flash data, or any number of things that look like memory when you test them carelessly. The conclusion went into the repository as a one-page document whose first line says, essentially, *stop repeating wrong assumptions*, and whose body is a list of what the datasheet really says, with page numbers, and a bold **RETRACTED** next to the claim I’d made.

The page is blunt about the consequences too.

- There is no external RAM. Don’t put code or state there.
- The usable program RAM is 2 KiB.
- The 2 KiB of video RAM on the chip holds the *layout* of the screen: which tile goes where. The tile patterns themselves come from the flash, and the flash is read-only.
- There is, therefore, nowhere on this board where a game can write its own graphics. This isn’t a tooling limit that clever packing might defeat. It’s a property of the hardware.

The eight games with their own graphics RAM, in other words, can only ever show one fixed set of tiles per menu entry. Choosing a different snapshot only decides *which* screen looks right.

So much for my plan to bring all my games along. There are two ways to deal with a game that needs a kind of memory the board doesn’t have: give up on it, or change the game.

In the final part, I do both.

## Part 11: If the board can’t do it, change the game

Every hardware hacker eventually faces the same choice: bend the hardware to your will, or bend your will to the hardware. I’d like to propose a third option: bend the games.

The library on the menu had been in motion the entire time. Back in November a handful of titles had been dropped for being too much trouble. In early December, Punisher gave way to Battle Chess and Indiana Jones, and Final Fantasy, Zelda and Mother were swapped out for Ninja Gaiden and Dragon Warrior. The menu was never a fixed thing; it was a running negotiation between what I wanted to play and what the chip was willing to run. By the 19th, with the datasheet’s verdict in, the negotiation got serious.

### Swapping in games with built-in graphics

The troublesome games, the eight with their own graphics RAM plus a few that leaned on fussy bank-switching, split into three groups.

**Games that have a twin.** The NES homebrew and ROM-hacking scene is vast, and many classic games have a patched version that moves the graphics into read-only memory and uses a different, better-supported bank-switching scheme. Those were the easy cases. Chip ‘n Dale and Tetris were swapped for versions built around a common bank-switching chip with graphics in ROM, and a mapper hack turned Metroid into a version that behaves in a way the board understands. (Metroid still stores its graphics in RAM, so it remains one of the games limited to a frozen snapshot of its tiles. It runs. It just shows one set of pictures.)

Mega Man was the most satisfying of these. A fan patch called Mega Man Remastered, applied to the original US ROM, produces a version with 256 KiB of program and 256 KiB of graphics ROM, so the game no longer needs a writable tile memory at all. The patch also switches off the game’s save-RAM support, which suits a board that has no RAM to save to. In the emulator it compares extremely well with the reference, and it’s the one case where the problem simply disappeared.

**Games with no twin, but with room to cheat.** Castlevania. I wasn’t willing to give up Castlevania.

Castlevania only uses a few distinct sets of tiles: one for the title screen, one for the gameplay, and a couple more. So I baked two of them into flash as read-only data. Then I took the game’s own tile-upload routine, the one that copies tiles into the picture unit, and replaced a three-byte instruction with a call to a 31-byte routine of mine. When the game starts uploading tiles, my routine peeks at where the game is reading them from, works out whether this is the title set or the gameplay set, and flips the chip’s graphics-bank register to point at the matching pre-baked copy. The upload itself goes nowhere and doesn’t matter. The game thinks it’s drawing its own tiles. The picture unit is actually reading mine.

It’s a hack on a hack. It also has an honest limitation: only two of the game’s four tile sets are covered, and the other scenes are untested. I’d call it plausible, not proven.

**Games that had to go.** Metal Gear, Maniac Mansion, Bionic Commando, Indiana Jones, Battle Chess and Dragon Warrior all dropped off the menu, as did Contra, replaced by Pinball Quest. Some drew tiles continuously, hundreds of times, so no snapshot would ever look right. Some had no spare room in the program for a trick like Castlevania’s. Dropping a game is not a failure. It is the last tool in the box, and I reached for it more than once.

### The fear of the one-way command

There’s a consequence of all this that deserves its own section, because it’s the one that actually worried me.

Games switch banks by writing to addresses that look like ROM. On a cartridge, a little mapper chip watches for those writes and acts on them. On this board, the same addresses are where the flash chip lives, and a flash chip can be reprogrammed by writing particular sequences of values to particular addresses. I did not want to find out what happens when a game’s bank-switching code accidentally spells a flash command. The flash is the one component on this board I can’t casually replace.

In practice the chip has a switch that disables those writes, and the stock firmware leaves writes to those addresses disabled, so, as far as I can tell, the risk is small. But “small” is not the same as “checked”, and the repository now has a gate for it. For each game, it records exactly which addresses the game writes to, and refuses the image if any of them are not on that game’s approved list. The list contains only the bank-switching addresses each game’s mapper is supposed to use. There is one exception that I had to pin down by hand: Ninja Gaiden’s original code increments a single byte in ROM space once at the end of each bank, a leftover from the original cartridge. It’s harmless here, and now it’s named, with its exact address and value, in the gate.

A related catch came from Chessmaster, whose reset code does a read-modify-write on a handful of addresses at start-up, a ritual the original cartridge’s mapper chip used to reset itself. On this board those writes get forwarded to the chip’s own bank registers, where they would do something nobody asked for. All nine copies were replaced with do-nothing instructions, and the check now counts zero left.

### Art, and a near-repeat

In the middle of all this I was also making the menu look the way I wanted. The new menu picture was prepared as a replacement for the old art, and the first attempt at building it caused a minor catastrophe in the tooling. The build script that produced the new menu image also carried two small patches to the menu’s *code*, and one of them wrote a jump into an area where an earlier image, back in the Alien 3 era, had also patched the menu, and had made every single row launch Alien 3.

I’d have been mortified, except that after the earlier incident I’d added an automated check for exactly this. It failed on the two places where the new image differed from the known-good menu code, and it told me so. The fix was to apply only the art, which is to say only data, on top of the known-good menu code. The menu’s code is still the same code that was proven on the board in the December 12th image.

The boot screen went through half a dozen variants along the way (I’d already made six of them during the early flashes), and a few of them will never ship.

### Three bonus rows

Once the games were sorted, I had a few slots left and an indulgent mood. The tail of the menu now has three rows that aren’t games.

- **FRACTAL** is a small program, written by someone else for the NES, that draws a Mandelbrot set in two colours and stops. I borrowed it from [mariogazziro’s Mandelbrot repository](https://github.com/mariogazziro/mandelbrot). It is self-contained and comes with its own graphics ROM, so it needs no special help to run on this chip, which makes it a good test of whether the hand-off works for software that knows nothing about the VT18.
- **BAD APPLE** is a port of the famous silhouette animation for the NES, from [0xagvz’s BadApple-NES](https://github.com/0xagvz/BadApple-NES). It’s lovely for a particular reason: the animation lives in the screen layout, which this board can change, and the tile set is fixed, which this board can handle. It’s the rare animation that fits the chip’s limits almost perfectly.
- **HACK.PNG** is a viewer I made that displays an image of my choosing in four shades of grey. I’ll leave it to you to guess what the image is.

### How sure was I?

By the 19th the project had a sense of honesty built into its paperwork. Every one of the 26 menu rows is labelled with how much evidence supports it.

- Six rows were proven on the board with exactly these bytes.
- Fourteen were new games on a mechanism that had been proven by other games.
- Four relied on something I’d never seen work on the board, either a new fix or a new patch.
- Two were frozen-snapshot games, working as designed but limited.

Automated checks never move a game up that list. Only the board does. I ran the whole menu through the emulator and a second, independent emulator and compared screenshots: twenty-six of twenty-six menus came up with no faults, seven games matched the reference nearly pixel for pixel, nine differed in ways that looked like timing or palette rather than garbage, two diverged in coherent ways (different game states, not garbage), and eight had nothing to compare against. And a one-page test sheet, with a checkbox per row, was ready for the bench.

### Flash, again

The plan for the 19th was the plan from every previous day: desolder, program, read back, resolder, play. The first step that mattered went wrong at the very first memory sector. The programmer, a Raspberry Pi, reported that the erase failed or timed out, possibly because the sector was protected. I asked the chip to identify itself. A flash chip answers that question with a manufacturer code and a device code. Mine answered with the same value in every field, 0x0031, which is not any code this chip is supposed to produce. A fresh readback showed a stuck pattern of the same value.

I’d like to tell you this was a profound mystery. It wasn’t. A chip that gives the same answer to every question isn’t being asked properly: something between the programmer and the chip was not connected, shorted, or powered the way I thought. The commit that records it says only “failed hardware flash”, and the notes after it are a checklist for myself: repair the power and solder connections, verify the chip’s ID, power-cycle, and complete a full verified readback before another attempt. The contents of the chip at that point were unknown, possibly partial, and not to be played.

It was, in other words, a bad soldering run. It happens.

I redid the solder. By that evening, the image was on the board, and the results worked.

### What I’d tell someone starting this today

Seven weeks. Well over six hundred commits. Something like a dozen trips through the desolder, flash, resolder, pray cycle. A mountain of notes, most of them written by software that never gets tired. Here’s what I’d keep.

1. **Find your answer key.** A dump of the stock firmware, which provably works on the real board, was worth more than every datasheet put together.
2. **A datasheet is a claim, not a fact.** Each time it disagreed with the board, the board was right: the instruction table, the interrupt bit, the vectors, the RAM, the external memory.
3. **Make your simulator pessimistic by default.** Mine was generous in the one place that mattered, and it cost me several flashes.
4. **Don’t measure with something that can be distorted.** A phone microphone and a loudness code cost me four days. Count the beeps instead.
5. **Write down your predictions before the experiment.** It’s the only way to be sure you’re learning something.
6. **Know what you actually want.** Mine was to play Castlevania. It took nearly seven weeks of reverse engineering before I admitted that.
7. **Label everything by how you know it.** When the retractions came, the notes could take them without falling apart.

The board on my desk now boots my picture, shows my menu, and runs my games. Not all of the ones I started with, and not every one has been tested yet. But the list is mine. The repository, with every false lead and every retraction still in its history, is where all of this lives.

If you’ve got a cheap multicart in a drawer, you know what to do.
