workspace "herdr-ide" "The C4 model of herdr-ide." {
    !identifiers hierarchical

    model {
        user = person "User" "Uses herdr-ide."
        system = softwareSystem "herdr-ide" "Purpose not written down yet."

        user -> system "Uses"
    }

    views {
        systemContext system context "System context" {
            include *
        }
    }
}
