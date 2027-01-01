namespace QuickUpdates;

/// <summary>A list that somebody made.</summary>
/// <param name="Id">MDBList's number. With an "e" in front: one that it brought in from elsewhere, such as Letterboxd.</param>
/// <param name="Time">The time of the year it is for. Empty: any.</param>
/// <param name="From">What it was published in. Empty: its maker is named.</param>
internal sealed record Shelf(string Id, string Name, string NameDe, string Line, string LineDe, string Time = "", string From = "", bool Own = false)
{
    /// <summary>
    /// Lists made by hand by people on MDBList, looked through one by one on 2027-01-01. Its own charts of popular lists are of no use here:
    /// most of those are made by filters, or for download programs. The names are ours, because many of theirs are notes to themselves.
    /// </summary>
    internal static readonly Shelf[] All =
    [
        new("76400", "The perfect heist", "Der perfekte Coup", "A plan, a crew and one thing nobody thought of.", "Ein Plan, ein Team und eine Sache, an die keiner gedacht hat."),
        new("143968", "Stuck in a time loop", "Gefangen in der Zeitschleife", "The same day again, until someone gets it right.", "Derselbe Tag noch mal, bis es endlich jemand richtig macht."),
        new("165640", "Time travel", "Zeitreisen", "Going back to fix things, and making them worse.", "Zurück, um etwas zu retten. Meistens wird es schlimmer."),
        new("146224", "Mind benders", "Filme, die den Kopf verdrehen", "You will want to talk about these afterwards.", "Danach will man darüber reden."),
        new("33627", "Didn't see that coming", "Damit hat keiner gerechnet", "Films with a twist. Don't look anything up first.", "Filme mit einer Wendung. Besser vorher nichts nachlesen."),
        new("211315", "Whodunits", "Wer war's?", "A body, a room full of suspects, and you guess along.", "Eine Leiche, lauter Verdächtige, und alle raten mit."),
        new("255872", "Twisty mysteries", "Verzwickte Fälle", "Cases where nothing is what it looks like.", "Fälle, in denen nichts so ist, wie es aussieht."),
        new("121077", "Psychological thrillers", "Psychothriller", "The danger is mostly in somebody's head.", "Die Gefahr sitzt meistens im Kopf."),
        new("163852", "Dark futures", "Düstere Zukunft", "Worlds you would rather not live in.", "Welten, in denen man lieber nicht leben möchte."),
        new("220468", "Lost in space", "Verloren im All", "Far from home, and it is quiet out there.", "Weit weg von zu Hause, und draußen ist es still."),
        new("218091", "The greatest science fiction", "Die beste Science-Fiction", "From Rolling Stone's 150 greatest.", "Aus den 150 besten des Rolling Stone.", From: "Rolling Stone"),
        new("135357", "Man against nature", "Mensch gegen Natur", "Mountains, oceans, and something with teeth.", "Berge, Meere und irgendwas mit Zähnen."),
        new("162564", "The end of the world", "Weltuntergang", "Storms, zombies, comets. Best on the big screen.", "Stürme, Zombies, Kometen. Am besten auf dem großen Bildschirm."),
        new("214837", "Revenge", "Rache", "They picked the wrong person.", "Sie haben sich mit dem Falschen angelegt."),
        new("103165", "Spies", "Spione", "Nobody here is who they say they are.", "Keiner hier ist, wer er zu sein vorgibt."),
        new("135314", "Courtroom dramas", "Vor Gericht", "Two sides, one truth, and a very good speech.", "Zwei Seiten, eine Wahrheit und eine sehr gute Rede."),
        new("214872", "Prison breaks", "Hinter Gittern", "Life inside, and the ways out.", "Das Leben im Gefängnis, und die Wege hinaus."),
        new("142039", "Mafia and gangsters", "Mafia und Gangster", "Family first. Then business.", "Erst die Familie. Dann das Geschäft."),
        new("165633", "On the killer's trail", "Dem Mörder auf der Spur", "Serial killers, and the people who look for them.", "Serienmörder, und die Leute, die sie suchen."),
        new("135322", "For Tarantino fans", "Für Tarantino-Fans", "Crooks who talk a lot, mostly from the nineties.", "Gauner, die viel reden, vor allem aus den Neunzigern."),
        new("230247", "Hackers", "Hacker", "Somebody types very fast, and then it goes wrong.", "Jemand tippt sehr schnell, und dann geht es schief."),
        new("210590", "Under water", "Unter Wasser", "Submarines and the deep sea. It gets tight.", "U-Boote und Tiefsee. Es wird eng."),
        new("122036", "Westerns", "Western", "Dust, horses and a long silence before the shot.", "Staub, Pferde und eine lange Stille vor dem Schuss."),
        new("144396", "Almost westerns", "Fast schon Western", "Big skies and bad decisions, often without horses.", "Weiter Himmel und schlechte Entscheidungen, oft ohne Pferde."),
        new("233105", "Samurai", "Samurai", "Honour, rain and very sharp swords.", "Ehre, Regen und sehr scharfe Schwerter."),
        new("219039", "On the road", "Unterwegs", "It is not about where they are going.", "Es geht nicht darum, wohin sie fahren."),
        new("116730", "Road trips", "Roadtrips", "Too many people in one car.", "Zu viele Leute in einem Auto."),
        new("136118", "Growing up", "Erwachsen werden", "First love, last summer, everything in between.", "Erste Liebe, letzter Sommer und alles dazwischen."),
        new("121091", "Feel-good films", "Gute-Laune-Filme", "For when the week was long enough.", "Für Wochen, die lang genug waren."),
        new("60867", "Bring tissues", "Taschentücher bereitlegen", "Good films for a good cry.", "Gute Filme zum Heulen."),
        new("164980", "Underrated comedies", "Unterschätzte Komödien", "Collected from what people on Reddit keep recommending.", "Gesammelt aus dem, was auf Reddit immer wieder empfohlen wird."),
        new("165613", "Dark comedies", "Schwarzer Humor", "You will laugh, and then wonder if you should have.", "Man lacht und fragt sich dann, ob man das darf."),
        new("150576", "Fake documentaries", "Falsche Dokus", "None of it is real. They all act as if it were.", "Nichts davon ist echt. Alle tun so, als ob."),
        new("147007", "Sports comedies", "Sportkomödien", "Terrible teams that might still win.", "Miese Teams, die vielleicht trotzdem gewinnen."),
        new("82518", "British comedy", "Britische Comedy", "Short episodes, dry jokes.", "Kurze Folgen, trockene Witze."),
        new("192380", "Music films", "Musikfilme", "Turn it up for these.", "Hier darf es lauter sein."),
        new("217450", "Films about food", "Filme übers Essen", "Don't start hungry.", "Nicht hungrig anfangen."),
        new("220322", "Cult classics", "Kultfilme", "The ones people quote for years.", "Die, aus denen jahrelang zitiert wird."),
        new("105276", "From A24", "Von A24", "One studio, and hardly a normal film.", "Ein Studio und kaum ein normaler Film."),
        new("234614", "One long take", "Ohne Schnitt", "Filmed in one go, or made to look like it.", "In einem Stück gedreht, oder es sieht zumindest so aus."),
        new("159398", "Great to look at", "Einfach schön anzusehen", "Dim the lights for these.", "Dafür lohnt es sich, das Licht auszumachen."),
        new("168821", "Beautiful light", "Schönes Licht", "Every frame could hang on a wall.", "Jedes Bild könnte an der Wand hängen."),
        new("106348", "Wes Anderson", "Wes Anderson", "Everything straight, everyone a little sad.", "Alles gerade, alle ein bisschen traurig."),
        new("141231", "The Coen brothers", "Die Coen-Brüder", "Small crimes that get out of hand.", "Kleine Verbrechen, die aus dem Ruder laufen."),
        new("174473", "Christopher Nolan", "Christopher Nolan", "Big pictures, and time never runs straight.", "Große Bilder, und die Zeit läuft nie geradeaus."),
        new("242110", "Alfred Hitchcock", "Alfred Hitchcock", "Still tense after all these years.", "Nach all den Jahren immer noch spannend."),
        new("109438", "The greatest films of all time", "Die besten Filme aller Zeiten", "What critics around the world voted for in 2022.", "Dafür stimmten 2022 Kritiker aus aller Welt.", From: "Sight and Sound"),
        new("135289", "Best of the 2010s", "Das Beste der 2010er", "One decade, picked by Rolling Stone.", "Ein Jahrzehnt, ausgewählt vom Rolling Stone.", From: "Rolling Stone"),
        new("238120", "World cinema", "Kino aus aller Welt", "From Empire's 100 best films not in English.", "Aus den 100 besten nicht englischen Filmen von Empire.", From: "Empire"),
        new("78360", "Best Picture winners", "Bester Film", "Each of these won the biggest Oscar.", "Jeder davon hat den wichtigsten Oscar gewonnen."),
        new("230471", "Winners at Cannes", "Gewinner in Cannes", "Each of these won the festival's top prize.", "Jeder davon hat den Hauptpreis des Festivals gewonnen."),
        new("161970", "The greatest shows", "Die besten Serien", "From Rolling Stone's 100 greatest.", "Aus den 100 besten des Rolling Stone.", From: "Rolling Stone"),
        new("132430", "Romantic comedies", "Romantische Komödien", "They will get together. It is still fun.", "Sie kriegen sich. Schön ist es trotzdem.", "valentine"),
        new("224196", "Summer films", "Sommerfilme", "Sun, pools and the odd shark.", "Sonne, Pools und ab und zu ein Hai.", "summer"),
        new("183562", "Summer blockbusters", "Sommer-Blockbuster", "The big ones. Make popcorn.", "Die ganz großen. Popcorn machen.", "summer"),
        new("218824", "Autumn films", "Herbstfilme", "Leaves, scarves and long talks.", "Laub, Schals und lange Gespräche.", "autumn"),
        new("116457", "Cozy autumn evenings", "Gemütliche Herbstabende", "For a blanket and something warm.", "Für eine Decke und etwas Warmes.", "autumn"),
        new("119698", "Halloween", "Halloween", "The scary ones.", "Die gruseligen.", "halloween"),
        new("165618", "Haunted houses", "Spukhäuser", "Should have moved out after the first night.", "Nach der ersten Nacht hätte man ausziehen sollen.", "halloween"),
        new("119709", "Halloween for everyone", "Halloween für alle", "A little spooky, fine for children.", "Ein bisschen gruselig, auch für Kinder.", "halloween"),
        new("221037", "Christmas films", "Weihnachtsfilme", "The ones everybody knows.", "Die, die jeder kennt.", "christmas"),
        new("115562", "Christmas classics", "Weihnachtsklassiker", "Some older, all with snow in them somewhere.", "Manche älter, irgendwo liegt immer Schnee.", "christmas"),
        new("197842", "Winter holidays", "Feiertage im Winter", "For the days when nobody has to get up.", "Für die Tage, an denen keiner aufstehen muss.", "christmas"),
    ];
}
