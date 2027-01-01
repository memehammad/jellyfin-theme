namespace QuickUpdates;

/// <summary>A list that somebody made.</summary>
/// <param name="Id">MDBList's number. With an "e" in front: one that it brought in from elsewhere, such as Letterboxd.</param>
/// <param name="Time">The time of the year it is for. Empty: any.</param>
/// <param name="From">What it was published in. Empty: its maker is named.</param>
internal sealed record Shelf(string Id, string Name, string NameDe, string Time = "", string From = "", bool Own = false)
{
    /// <summary>
    /// Lists made by hand by people on MDBList, looked through one by one on 2027-01-01. Its own charts of popular lists are of no use here:
    /// most of those are made by filters, or for download programs. The names are ours, because many of theirs are notes to themselves. Plain ones: they say what the list is, and nothing else.
    /// </summary>
    internal static readonly Shelf[] All =
    [
        new("76400", "Heist films", "Heist-Filme"),
        new("143968", "Time loops", "Zeitschleifen"),
        new("165640", "Time travel", "Zeitreisen"),
        new("146224", "Mind-bending films", "Filme zum Mitdenken"),
        new("33627", "Plot twists", "Filme mit Wendung"),
        new("211315", "Whodunits", "Krimis zum Miträtseln"),
        new("121077", "Psychological thrillers", "Psychothriller"),
        new("163852", "Dystopias", "Dystopien"),
        new("220468", "Space films", "Weltraumfilme"),
        new("218091", "The greatest science fiction", "Die beste Science-Fiction", From: "Rolling Stone"),
        new("135357", "Survival films", "Survival-Filme"),
        new("162564", "Disaster films", "Katastrophenfilme"),
        new("214837", "Revenge films", "Rachefilme"),
        new("103165", "Spy films", "Spionagefilme"),
        new("135314", "Courtroom dramas", "Gerichtsdramen"),
        new("214872", "Prison films", "Gefängnisfilme"),
        new("142039", "Mafia and gangster films", "Mafia- und Gangsterfilme"),
        new("165633", "Serial killer films", "Serienmörder-Filme"),
        new("135322", "For Tarantino fans", "Für Tarantino-Fans"),
        new("230247", "Hacker films", "Hackerfilme"),
        new("210590", "Submarine films", "U-Boot-Filme"),
        new("122036", "Westerns", "Western"),
        new("144396", "Neo-westerns", "Neo-Western"),
        new("233105", "Samurai films", "Samuraifilme"),
        new("219039", "Road movies", "Roadmovies"),
        new("136118", "Coming-of-age films", "Filme übers Erwachsenwerden"),
        new("121091", "Feel-good films", "Feel-Good-Filme"),
        new("60867", "Tearjerkers", "Filme zum Weinen"),
        new("164980", "Underrated comedies", "Unterschätzte Komödien"),
        new("165613", "Dark comedies", "Schwarze Komödien"),
        new("150576", "Mockumentaries", "Mockumentarys"),
        new("147007", "Sports comedies", "Sportkomödien"),
        new("82518", "British comedy", "Britische Comedy"),
        new("192380", "Music films", "Musikfilme"),
        new("217450", "Food films", "Filme übers Essen"),
        new("220322", "Cult classics", "Kultfilme"),
        new("105276", "A24 films", "Filme von A24"),
        new("234614", "One-shot films", "One-Shot-Filme"),
        new("159398", "Visually stunning films", "Bildgewaltige Filme"),
        new("106348", "Wes Anderson", "Wes Anderson"),
        new("141231", "The Coen brothers", "Die Coen-Brüder"),
        new("174473", "Christopher Nolan", "Christopher Nolan"),
        new("242110", "Alfred Hitchcock", "Alfred Hitchcock"),
        new("109438", "The greatest films of all time", "Die besten Filme aller Zeiten", From: "Sight and Sound"),
        new("135289", "Best films of the 2010s", "Die besten Filme der 2010er", From: "Rolling Stone"),
        new("238120", "The best of world cinema", "Das Beste aus dem Weltkino", From: "Empire"),
        new("78360", "Best Picture winners", "Oscar: Bester Film"),
        new("230471", "Palme d'Or winners", "Gewinner der Goldenen Palme"),
        new("161970", "The greatest TV shows", "Die besten Serien", From: "Rolling Stone"),
        new("132430", "Romantic comedies", "Romantische Komödien", "valentine"),
        new("224196", "Summer films", "Sommerfilme", "summer"),
        new("183562", "Summer blockbusters", "Sommer-Blockbuster", "summer"),
        new("218824", "Autumn films", "Herbstfilme", "autumn"),
        new("119698", "Halloween", "Halloween", "halloween"),
        new("165618", "Haunted houses", "Spukhäuser", "halloween"),
        new("119709", "Halloween for the family", "Halloween für die Familie", "halloween"),
        new("221037", "Christmas films", "Weihnachtsfilme", "christmas"),
        new("115562", "Christmas classics", "Weihnachtsklassiker", "christmas"),
    ];
}
