# main.py - COMPLETE FINAL VERSION WITH ALL 9 TEAMS
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
from bs4 import BeautifulSoup
import sqlite3
from datetime import datetime
import time

class OACScraper:
    def __init__(self, db_path="soccer_oac.db"):
        self.driver = webdriver.Chrome()
        self.db_path = db_path
        self.setup_database()
    
    def setup_database(self):
        """Create all necessary tables"""
        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()

        # Standings table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS Standings (
                season TEXT,
                team_name TEXT,
                conference_record TEXT,
                points INTEGER,
                overall_record TEXT,
                scraped_date TEXT,
                PRIMARY KEY (season, team_name)
            )
        """)
        
        # Matches table
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS Matches (
                match_id INTEGER PRIMARY KEY AUTOINCREMENT,
                season TEXT,
                date TEXT,
                home_team TEXT,
                away_team TEXT,
                home_score INTEGER,
                away_score INTEGER,
                match_url TEXT,
                UNIQUE(season, date, home_team, away_team)
            )
        """)
        
        # Players table - roster information
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS Players (
                player_name TEXT,
                team_name TEXT,
                season TEXT,
                jersey_number TEXT,
                position TEXT,
                year TEXT,
                height TEXT,
                hometown TEXT,
                high_school TEXT,
                PRIMARY KEY (player_name, team_name, season)
            )
        """)
        
        # TeamStats - from team statistics page
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS TeamStats (
                team_name TEXT,
                season TEXT,
                goals INTEGER,
                goals_per_game REAL,
                shots INTEGER,
                shots_per_game REAL,
                shots_percentage REAL,
                shots_on_goal TEXT,
                shots_on_goal_percentage REAL,
                yellow_cards INTEGER,
                red_cards INTEGER,
                assists INTEGER,
                saves INTEGER,
                fouls INTEGER,
                corner_kicks INTEGER,
                penalty_kicks TEXT,
                goals_against INTEGER,
                shots_against INTEGER,
                penalty_kicks_against TEXT,
                PRIMARY KEY (team_name, season)
            )
        """)
        
        # PlayerStats - offensive stats
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS PlayerStats (
                player_name TEXT,
                team_name TEXT,
                season TEXT,
                games_played INTEGER,
                games_started INTEGER,
                minutes INTEGER,
                goals INTEGER,
                assists INTEGER,
                points INTEGER,
                shots INTEGER,
                shot_percentage REAL,
                shots_on_goal INTEGER,
                sog_percentage REAL,
                yellow_red_cards TEXT,
                game_winners INTEGER,
                penalty_kicks TEXT,
                PRIMARY KEY (player_name, team_name, season)
            )
        """)
        
        # GoalkeeperStats
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS GoalkeeperStats (
                player_name TEXT,
                team_name TEXT,
                season TEXT,
                games_played INTEGER,
                games_started INTEGER,
                minutes REAL,
                goals_against INTEGER,
                goals_against_avg REAL,
                saves INTEGER,
                save_percentage REAL,
                wins INTEGER,
                losses INTEGER,
                ties INTEGER,
                shutouts TEXT,
                shots_faced INTEGER,
                PRIMARY KEY (player_name, team_name, season)
            )
        """)
        
        conn.commit()
        conn.close()
        print("✓ Database tables created")
    
    def dismiss_cookie_popup(self):
        """Dismiss cookie consent popups that block clicking"""
        try:
            time.sleep(2)
            
            
            try:
                self.driver.execute_script("""
                    var popup = document.getElementById('transcend-consent-manager');
                    if (popup) popup.style.display = 'none';
                """)
            except:
                pass
            
            
            try:
                accept_btns = self.driver.find_elements(By.XPATH, 
                    "//button[contains(text(), 'Accept') or contains(text(), 'accept')]")
                if accept_btns:
                    accept_btns[0].click()
                    time.sleep(1)
            except:
                pass
                
        except Exception as e:
            pass
    
    # Map OAC season label → standings page ID
    STANDINGS_IDS = {
        "2020-21": "81",
        "2021-22": "82",
        "2022-23": "83",
        "2023-24": "211",
        "2024-25": "224",
    }

    def scrape_standings(self, season="2024-25"):
        """Scrape standings using season-specific OAC standings page ID"""
        standings_id = self.STANDINGS_IDS.get(season)
        if not standings_id:
            print(f"⚠ No standings ID known for season {season}, skipping.")
            return
        url = f"https://oac.org/standings.aspx?standings={standings_id}"
        self.driver.get(url)
        time.sleep(2)
        
        soup = BeautifulSoup(self.driver.page_source, "html.parser")

        # Find the standings table (sidearm-standings-table)
        table = soup.find("table", class_=lambda c: c and "standings" in c)
        if not table:
            table = soup.find("table")

        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()
        inserted = 0

        if table:
            # Detect column layout from headers (non-aria-hidden th cells)
            thead = table.find("thead")
            headers = []
            if thead:
                headers = [th.get_text(strip=True).lower()
                           for th in thead.find_all("th")
                           if th.get("aria-hidden") != "true"]

            # New format (2024-25): School | OAC Record | Pts | Win% | Overall Record
            # Old format (2022-23 and earlier): School | Conf GP | Conf Record | Win% | Overall GP | Overall Record | Win%
            has_pts_col = any("pt" in h for h in headers)

            tbody = table.find("tbody")
            rows = tbody.find_all("tr") if tbody else []
            for row in rows:
                # Only keep visible (non-aria-hidden) cells
                tds = [td for td in row.find_all("td")
                       if td.get("aria-hidden") != "true"]
                if len(tds) < 3:
                    continue

                name = tds[0].get_text(strip=True)
                if not name or name.lower() in ('team', 'school', ''):
                    continue

                if has_pts_col:
                    # New format: [0]=School [1]=Conf Record [2]=Pts [3]=Win% [4]=Overall Record
                    conf_record    = tds[1].get_text(strip=True) if len(tds) > 1 else ""
                    overall_record = tds[4].get_text(strip=True) if len(tds) > 4 else ""
                else:
                    # Old format: [0]=School [1]=Conf GP [2]=Conf Record [3]=Win% [4]=Overall GP [5]=Overall Record
                    conf_record    = tds[2].get_text(strip=True) if len(tds) > 2 else ""
                    overall_record = tds[5].get_text(strip=True) if len(tds) > 5 else ""

                # Calculate points from conference record (3W + 1T + 0L)
                def calc_points(record):
                    try:
                        parts = record.split('-')
                        w, t = int(parts[0]), int(parts[2]) if len(parts) >= 3 else 0
                        return w * 3 + t
                    except:
                        return None

                pts = calc_points(conf_record)

                cursor.execute("""
                    INSERT OR REPLACE INTO Standings
                    VALUES (?, ?, ?, ?, ?, ?)
                """, (season, name, conf_record, pts, overall_record,
                      datetime.now().isoformat()))
                inserted += 1

        conn.commit()
        conn.close()
        print(f"✓ Scraped {inserted} teams standings for {season}")
    
    def _date_to_season(self, date_str):
        """Derive OAC season label from a game date string.
        Handles formats like 'Tuesday 8/19/2025', 'Sep 1, 2023', '09/01/2023'.
        """
        s = date_str.strip()
        # Strip leading day name if present (e.g. "Tuesday 8/19/2025" -> "8/19/2025")
        parts = s.split(' ', 1)
        if len(parts) == 2 and parts[0].rstrip('.') in (
            'Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'
        ):
            s = parts[1].strip()

        for fmt in ["%m/%d/%Y", "%b %d, %Y", "%B %d, %Y", "%-m/%-d/%Y"]:
            try:
                dt = datetime.strptime(s, fmt)
                y, m = dt.year, dt.month
                if m >= 8:
                    return f"{y}-{str(y + 1)[2:]}"
                else:
                    return f"{y - 1}-{str(y)[2:]}"
            except:
                continue
        return None

    def scrape_all_matches(self):
        """Scrape all matches across all seasons."""
        self.driver.get("https://oac.org/calendar.aspx?path=msoc")
        time.sleep(3)

        # Wait for the datepicker to fully initialize before setting values
        WebDriverWait(self.driver, 10).until(
            EC.presence_of_element_located((By.ID, "sidearm-calendar-chooser-start-date"))
        )
        time.sleep(2)

        # Use Pika datepicker's internal observable to set dates, then click GO by ID
        self.driver.execute_script("""
            function setDate(id, val) {
                var el = document.getElementById(id);
                if (!el) return;
                var setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
                setter.call(el, val);
                el.dispatchEvent(new Event('input',  {bubbles: true}));
                el.dispatchEvent(new Event('change', {bubbles: true}));
                el.dispatchEvent(new Event('blur',   {bubbles: true}));
            }
            setDate('sidearm-calendar-chooser-start-date', '08/01/2020');
            setDate('sidearm-calendar-chooser-end-date',   '11/30/2025');
        """)
        time.sleep(1)

        # Click GO by its known ID
        try:
            go = self.driver.find_element(By.ID, "sidearm-calendar-chooser-button")
            self.driver.execute_script("arguments[0].click();", go)
            print("✓ GO clicked, waiting for results...")
            time.sleep(6)
        except Exception as e:
            print(f"⚠ GO click failed: {e}")

        print("Waiting for JavaScript to load games...")
        try:
            WebDriverWait(self.driver, 15).until(
                EC.presence_of_element_located((By.CLASS_NAME, "sidearm-calendar-list-group-list-game-team-title"))
            )
            time.sleep(2)
        except:
            print("Timeout waiting for games to load")
            return 0

        soup = BeautifulSoup(self.driver.page_source, "html.parser")
        games = soup.find_all("tr", class_="sidearm-calendar-list-group-list-game")
        print(f"Found {len(games)} games across all seasons")

        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()
        matches_added = 0

        for game in games:
            try:
                date_cell = game.find("span", {"data-bind": lambda x: x and "formatDate" in x})
                date = date_cell.text.strip() if date_cell else "Unknown"

                season = self._date_to_season(date)
                if not season:
                    continue

                team_title_divs = game.find_all("div", class_="sidearm-calendar-list-group-list-game-team-title-and-score")
                if len(team_title_divs) < 2:
                    continue

                away_div = team_title_divs[0]
                away_team_span = away_div.find("span", class_="sidearm-calendar-list-group-list-game-team-title")
                away_team = "Unknown"
                if away_team_span:
                    link = away_team_span.find("a")
                    away_team = link.text.strip() if link else away_team_span.text.strip().replace("(Away)", "").strip()

                home_div = team_title_divs[1]
                home_team_span = home_div.find("span", class_="sidearm-calendar-list-group-list-game-team-title")
                home_team = "Unknown"
                if home_team_span:
                    link = home_team_span.find("a")
                    home_team = link.text.strip() if link else home_team_span.text.strip().replace("(Home)", "").strip()

                away_score = None
                home_score = None
                away_score_span = away_div.find("span", class_="sidearm-calendar-list-group-list-game-team-score")
                if away_score_span and away_score_span.text.strip():
                    try: away_score = int(away_score_span.text.strip())
                    except: pass
                home_score_span = home_div.find("span", class_="sidearm-calendar-list-group-list-game-team-score")
                if home_score_span and home_score_span.text.strip():
                    try: home_score = int(home_score_span.text.strip())
                    except: pass

                box_score_link = None
                links_cell = game.find("td", class_=lambda x: x and "game-links" in x)
                if links_cell:
                    a = links_cell.find("a", href=True)
                    if a:
                        box_score_link = a.get("href")
                        if not box_score_link.startswith("http"):
                            box_score_link = "https://oac.org" + box_score_link

                cursor.execute("""
                    INSERT OR REPLACE INTO Matches
                    (season, date, home_team, away_team, home_score, away_score, match_url)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                """, (season, date, home_team, away_team, home_score, away_score, box_score_link))
                matches_added += 1

            except Exception:
                continue

        conn.commit()
        conn.close()
        print(f"✓ Scraped {matches_added} total matches across all seasons\n")
        return matches_added
    
    def scrape_team_roster(self, team_name, roster_url, season="2024-25"):
        
        print(f"{'='*60}")
        print(f"Scraping roster for {team_name}...")
        print(f"{'='*60}")
        
        self.driver.get(roster_url)
        time.sleep(3)
        self.dismiss_cookie_popup()
        
        soup = BeautifulSoup(self.driver.page_source, "html.parser")
        
        players = soup.find_all("li", class_="sidearm-roster-player")
        print(f"Found {len(players)} players")
        
        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()
        
        players_added = 0
        
        for player in players:
            try:
                # Get player name
                name_div = player.find("div", class_="sidearm-roster-player-name")
                if not name_div:
                    continue
                    
                name_link = name_div.find("a")
                if not name_link:
                    continue
                
                player_name = name_link.text.strip()
                
                # Get jersey number
                number_elem = player.find("div", class_="sidearm-roster-player-jersey-number")
                number = number_elem.text.strip() if number_elem else None
                
                # Get position 
                position_elem = player.find("div", class_="sidearm-roster-player-position")
                if position_elem:
                    position_text = position_elem.text.strip()
                    
                    lines = [line.strip() for line in position_text.split('\n') if line.strip()]
                    position = None
                    
                    for line in reversed(lines):
                        if len(line) <= 3 and line.isupper():
                            position = line
                            break
                    if not position and lines:
                        
                        position = lines[0].split()[0]
                else:
                    position = None
                
                # Get year
                year_elem = player.find("span", class_="sidearm-roster-player-academic-year")
                year = year_elem.text.strip() if year_elem else None
                
                # Get hometown
                hometown_elem = player.find("span", class_="sidearm-roster-player-hometown")
                hometown = hometown_elem.text.strip() if hometown_elem else None
                
                # Get height
                height_elem = player.find("span", class_="sidearm-roster-player-height")
                height = height_elem.text.strip() if height_elem else None
                
                # Get high school
                hs_elem = player.find("span", class_="sidearm-roster-player-highschool")
                high_school = hs_elem.text.strip() if hs_elem else None
                
                # Insert into Players table
                cursor.execute("""
                    INSERT OR REPLACE INTO Players 
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    player_name, team_name, season, number,
                    position, year, height, hometown, high_school
                ))
                
                players_added += 1
                
            except Exception as e:
                continue
        
        conn.commit()
        conn.close()
        
        print(f"✓ Added {players_added} players to roster\n")
        return players_added
    
    def scrape_team_roster_table(self, team_name, roster_url, season="2024-25"):
        """Scrape table-based roster (for Muskingum and Ohio Northern) - VERTICAL layout"""
        print(f"{'='*60}")
        print(f"Scraping roster for {team_name} (table format)...")
        print(f"{'='*60}")
        
        self.driver.get(roster_url)
        time.sleep(3)
        self.dismiss_cookie_popup()
        
        soup = BeautifulSoup(self.driver.page_source, "html.parser")
        
        table = soup.find("table")
        if not table:
            print(f"✗ No table found")
            return 0
        
        tbody = table.find("tbody")
        if not tbody:
            print(f"✗ No tbody found")
            return 0
        
        rows = tbody.find_all("tr")
        print(f"Found {len(rows)} rows")
        
        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()
        
        players_added = 0
        
        for row in rows:
            try:
                
                number_cell = row.find("td", {"data-field": "number"})
                name_cell = row.find("th", {"data-field": lambda x: x and "first_name" in x})
                position_cell = row.find("td", {"data-field": lambda x: x and "pos" in x.lower()}) if not row.find("td", {"data-field": "position"}) else row.find("td", {"data-field": "position"})
                year_cell = row.find("td", {"data-field": lambda x: x and ("year" in x.lower() or "yr" in x.lower() or "acad" in x.lower() or "class" in x.lower())}) if not row.find("td", {"data-field": "year"}) else row.find("td", {"data-field": "year"})
                hometown_cell = row.find("td", {"data-field": lambda x: x and "hometown" in x})

                
                number = number_cell.text.strip() if number_cell else None

                
                if name_cell:
                    name_link = name_cell.find("a")
                    if name_link:
                        player_name = name_link.text.strip()
                        player_name = ' '.join(player_name.split())
                    else:
                        continue
                else:
                    continue

                
                if not player_name or len(player_name) < 2:
                    continue

                def extract_value_from_cell(cell):
                    """Return the non-label span text, or plain cell text if no spans."""
                    if cell is None:
                        return None
                    for span in cell.find_all("span"):
                        if 'label' not in span.get('class', []):
                            val = span.get_text(strip=True)
                            if val:
                                return val
                            
                    label = cell.find("span", class_="label")
                    if label:
                        label_text = label.get_text()
                        full_text = cell.get_text(strip=True)
                        val = full_text.replace(label_text.strip(), "").strip()
                        return val if val else None
                    return cell.get_text(strip=True) or None

                position = extract_value_from_cell(position_cell)
                year = extract_value_from_cell(year_cell)

                hometown = None
                high_school = None
                raw_hometown = extract_value_from_cell(hometown_cell)
                if raw_hometown:
                    parts = [p.strip() for p in raw_hometown.split("/")]
                    hometown = parts[0] if parts[0] else None
                    high_school = parts[1] if len(parts) > 1 and parts[1] else None

                # Fallback: if any field still None, scan all tds for label spans
                if position is None or year is None or hometown is None:
                    for cell in row.find_all("td"):
                        label_span = cell.find("span", class_="label")
                        if not label_span:
                            continue
                        label_text = label_span.get_text(strip=True).lower()
                        val = extract_value_from_cell(cell)
                        if val is None:
                            continue
                        if position is None and ("pos" in label_text):
                            position = val
                        elif year is None and any(k in label_text for k in ("yr", "year", "class", "acad", "elig")):
                            year = val
                        elif hometown is None and ("hometown" in label_text or "city" in label_text or "from" in label_text):
                            parts = [p.strip() for p in val.split("/")]
                            hometown = parts[0] if parts[0] else None
                            if high_school is None:
                                high_school = parts[1] if len(parts) > 1 and parts[1] else None

                
                cursor.execute("""
                    INSERT OR REPLACE INTO Players
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    player_name, team_name, season, number,
                    position, year, None, hometown, high_school
                ))

                players_added += 1

            except Exception as e:
                continue
        
        conn.commit()
        conn.close()
        
        print(f"✓ Added {players_added} players to roster\n")
        return players_added
    
    def scrape_all_rosters(self, season="2024-25"):
        """Scrape rosters for all OAC teams"""
        # Standard Sidearm sites use the end year as a single number in the path
        # e.g. "2024-25" -> /2025,  "2023-24" -> /2024,  "2022-23" -> /2023
        end_year = int(season.split('-')[0]) + 1

        team_roster_urls = {
            "Baldwin Wallace": f"https://bwyellowjackets.com/sports/mens-soccer/roster/{end_year}",
            "Capital":         f"https://athletics.capital.edu/sports/mens-soccer/roster/{end_year}",
            "Heidelberg":      f"https://www.bergathletics.com/sports/mens-soccer/roster/{end_year}",
            "Marietta":        f"https://pioneers.marietta.edu/sports/mens-soccer/roster/{end_year}",
            "Mount Union":     f"https://athletics.mountunion.edu/sports/mens-soccer/roster/{end_year}",
            "Otterbein":       f"https://otterbeincardinals.com/sports/mens-soccer/roster/{end_year}",
            "Wilmington":      f"https://wilmingtonquakers.com/sports/mens-soccer/roster/{end_year}",
        }

        # Muskingum and Ohio Northern embed the year in the URL path (shifted +1)
        url_year = self._custom_url_year(season)
        table_roster_urls = {
            "Muskingum":    f"https://fightingmuskies.com/sports/msoc/{url_year}/roster",
            "Ohio Northern": f"https://www.onusports.com/sports/msoc/{url_year}/roster",
        }
        
        total_players = 0
        
        
        for team_name, roster_url in team_roster_urls.items():
            try:
                count = self.scrape_team_roster(team_name, roster_url, season)
                total_players += count
            except Exception as e:
                print(f"✗ Error scraping {team_name} roster: {e}\n")
                continue
        
        
        for team_name, roster_url in table_roster_urls.items():
            try:
                count = self.scrape_team_roster_table(team_name, roster_url, season)
                total_players += count
            except Exception as e:
                print(f"✗ Error scraping {team_name} roster: {e}\n")
                continue
        
        print(f"{'='*60}")
        print(f"✓✓✓ TOTAL ROSTER PLAYERS: {total_players}")
        print(f"{'='*60}\n")
        return total_players
    
    def scrape_team_stats_page(self, team_name, stats_url, season="2024-25"):
        """Scrape team statistics page - gets team stats, player stats, and goalkeeper stats"""
        print(f"{'='*60}")
        print(f"Scraping statistics for {team_name}...")
        print(f"{'='*60}")
        
        self.driver.get(stats_url)
        time.sleep(3)
        self.dismiss_cookie_popup()
        
        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()
        
        # STEP 1: Scrape TEAM stats
        try:
            soup = BeautifulSoup(self.driver.page_source, "html.parser")
            
            team_table = soup.find("table")
            if team_table:
                team_stats = {}
                rows = team_table.find_all("tr")
                
                for row in rows:
                    cells = row.find_all("td")
                    if len(cells) >= 3:
                        # Get stat name and convert to lowercase for matching
                        stat_name_raw = cells[0].text.strip()
                        stat_name = stat_name_raw.lower()
                        bw_value = cells[1].text.strip()
                        opponent_value = cells[2].text.strip()
                        
                        # Match based on the full stat name (which includes newline + abbreviation)
                        if stat_name.startswith('goals per game'):
                            team_stats['goals_per_game'] = self._parse_float(bw_value)
                        elif stat_name.startswith('goals'):
                            team_stats['goals'] = self._parse_number(bw_value)
                            team_stats['goals_against'] = self._parse_number(opponent_value)
                        elif stat_name.startswith('shots per game'):
                            team_stats['shots_per_game'] = self._parse_float(bw_value)
                        elif stat_name.startswith('shots percentage'):
                            team_stats['shots_percentage'] = self._parse_float(bw_value)
                        elif stat_name.startswith('shots on goal percentage'):
                            team_stats['shots_on_goal_percentage'] = self._parse_float(bw_value)
                        elif stat_name.startswith('shots on goal'):
                            team_stats['shots_on_goal'] = bw_value
                        elif stat_name.startswith('shots'):
                            team_stats['shots'] = self._parse_number(bw_value)
                            team_stats['shots_against'] = self._parse_number(opponent_value)
                        elif stat_name.startswith('yellow cards'):
                            team_stats['yellow_cards'] = self._parse_number(bw_value)
                        elif stat_name.startswith('red cards'):
                            team_stats['red_cards'] = self._parse_number(bw_value)
                        elif stat_name.startswith('assists'):
                            team_stats['assists'] = self._parse_number(bw_value)
                        elif stat_name.startswith('saves'):
                            team_stats['saves'] = self._parse_number(bw_value)
                        elif stat_name.startswith('fouls'):
                            team_stats['fouls'] = self._parse_number(bw_value)
                        elif stat_name.startswith('corner kicks'):
                            team_stats['corner_kicks'] = self._parse_number(bw_value)
                        elif stat_name.startswith('penalty kicks'):
                            team_stats['penalty_kicks'] = bw_value
                            team_stats['penalty_kicks_against'] = opponent_value
                
                cursor.execute("""
                    INSERT OR REPLACE INTO TeamStats VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    team_name, season,
                    team_stats.get('goals'), team_stats.get('goals_per_game'),
                    team_stats.get('shots'), team_stats.get('shots_per_game'),
                    team_stats.get('shots_percentage'), team_stats.get('shots_on_goal'),
                    team_stats.get('shots_on_goal_percentage'),
                    team_stats.get('yellow_cards'), team_stats.get('red_cards'),
                    team_stats.get('assists'), team_stats.get('saves'),
                    team_stats.get('fouls'), team_stats.get('corner_kicks'),
                    team_stats.get('penalty_kicks'),
                    team_stats.get('goals_against'), team_stats.get('shots_against'),
                    team_stats.get('penalty_kicks_against')
                ))
                print(f"✓ Scraped team stats")
                conn.commit()
        except Exception as e:
            print(f"✗ Error scraping team stats: {e}")
        
        
        try:
            self.driver.execute_script("""
                var tabs = document.querySelectorAll('a[href*="individual"]');
                for (var i = 0; i < tabs.length; i++) {
                    if (tabs[i].textContent.includes('INDIVIDUAL')) {
                        tabs[i].click();
                        break;
                    }
                }
            """)
            time.sleep(3)
            
            soup = BeautifulSoup(self.driver.page_source, "html.parser")
            
            # Get ALL tables, offensive is table index 1
            all_tables = soup.find_all("table")
            if len(all_tables) > 1:
                offensive_table = all_tables[1]
                tbody = offensive_table.find("tbody")
                if tbody:
                    rows = tbody.find_all("tr")
                    players_added = 0
                    
                    for row in rows:
                        cells = row.find_all("td")
                        if len(cells) >= 10:
                            jersey = cells[0].text.strip()
                            
                            # Fix: Cell 1 has player name duplicated like "Skladany, Mathew\nSkladany, Mathew"
                            player_name_raw = cells[1].text.strip()
                            # Split by newline and take first occurrence
                            player_name = player_name_raw.split('\n')[0].strip()
                            # Remove jersey number if it's at the start
                            if player_name.startswith(jersey):
                                player_name = player_name[len(jersey):].strip()
                            
                            if not player_name or player_name.lower() in ['total', 'totals', 'team']:
                                continue
                            
                            gp = self._parse_number(cells[2].text.strip())
                            gs = self._parse_number(cells[3].text.strip())
                            minutes = self._parse_number(cells[4].text.strip())
                            goals = self._parse_number(cells[5].text.strip())
                            assists = self._parse_number(cells[6].text.strip())
                            points = self._parse_number(cells[7].text.strip())
                            shots = self._parse_number(cells[8].text.strip())
                            shot_pct = self._parse_float(cells[9].text.strip())
                            sog = self._parse_number(cells[10].text.strip()) if len(cells) > 10 else None
                            sog_pct = self._parse_float(cells[11].text.strip()) if len(cells) > 11 else None
                            yc_rc = cells[12].text.strip() if len(cells) > 12 else None
                            gw = self._parse_number(cells[13].text.strip()) if len(cells) > 13 else None
                            pk = cells[14].text.strip() if len(cells) > 14 else None
                            
                            cursor.execute("""
                                INSERT OR REPLACE INTO PlayerStats VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """, (
                                player_name, team_name, season,
                                gp, gs, minutes, goals, assists, points,
                                shots, shot_pct, sog, sog_pct, yc_rc, gw, pk
                            ))
                            players_added += 1
                    
                    print(f"✓ Scraped {players_added} offensive players")
                    conn.commit()
            else:
                print(f"✗ Not enough tables found")
        except Exception as e:
            print(f"✗ Error scraping offensive stats: {e}")
        
        
        try:
            soup = BeautifulSoup(self.driver.page_source, "html.parser")
            
        
            all_tables = soup.find_all("table")
            if len(all_tables) > 2:
                gk_table = all_tables[2]
                tbody = gk_table.find("tbody")
                if tbody:
                    rows = tbody.find_all("tr")
                    gk_added = 0
                    
                    for row in rows:
                        cells = row.find_all("td")
                        if len(cells) >= 10:
                            jersey = cells[0].text.strip()
                            
                            
                            player_name_raw = cells[1].text.strip()
                            player_name = player_name_raw.split('\n')[0].strip()
                            if player_name.startswith(jersey):
                                player_name = player_name[len(jersey):].strip()
                            
                            if not player_name or player_name.lower() in ['total', 'totals', 'opponents', 'team']:
                                continue
                            
                            gp = self._parse_number(cells[2].text.strip())
                            gs = self._parse_number(cells[3].text.strip())
                            
                            
                            minutes_text = cells[4].text.strip()
                            if ':' in minutes_text:
                                
                                parts = minutes_text.split(':')
                                minutes = float(parts[0]) + (float(parts[1]) / 60.0)
                            else:
                                minutes = self._parse_float(minutes_text)
                            
                            ga = self._parse_number(cells[5].text.strip())
                            gaa = self._parse_float(cells[6].text.strip())
                            saves = self._parse_number(cells[7].text.strip())
                            save_pct = self._parse_float(cells[8].text.strip())
                            wins = self._parse_number(cells[9].text.strip())
                            losses = self._parse_number(cells[10].text.strip()) if len(cells) > 10 else None
                            ties = self._parse_number(cells[11].text.strip()) if len(cells) > 11 else None
                            shutouts = cells[12].text.strip() if len(cells) > 12 else None
                            sf = self._parse_number(cells[13].text.strip()) if len(cells) > 13 else None
                            
                            cursor.execute("""
                                INSERT OR REPLACE INTO GoalkeeperStats VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """, (
                                player_name, team_name, season,
                                gp, gs, minutes, ga, gaa, saves, save_pct,
                                wins, losses, ties, shutouts, sf
                            ))
                            gk_added += 1
                    
                    print(f"✓ Scraped {gk_added} goalkeepers")
                    conn.commit()
            else:
                print(f"✗ Not enough tables for goalkeepers")
        except Exception as e:
            print(f"✗ Error scraping goalkeeper stats: {e}")
        
        conn.commit()
        conn.close()
        print()
    
    def scrape_custom_stats_pages(self, team_name, base_url, season="2024-25"):

        print(f"{'='*60}")
        print(f"Scraping statistics for {team_name} (custom format)...")
        print(f"{'='*60}")
        
        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()
        
    
        try:
            lineup_url = f"{base_url}?view=lineup"
            self.driver.get(lineup_url)
            time.sleep(3)
            self.dismiss_cookie_popup()

            soup = BeautifulSoup(self.driver.page_source, "html.parser")
            tables = soup.find_all("table")
            team_stats = {}

            for table in tables:
                thead = table.find("thead")
                if not thead:
                    continue
                headers = [th.get_text(strip=True).lower() for th in thead.find_all(["th", "td"])]

                
                tbody = table.find("tbody")
                if not tbody:
                    continue
                total_row = None
                for row in tbody.find_all("tr"):
                    cells = row.find_all(["td", "th"])
                    if cells and cells[0].get_text(strip=True).lower() == "total":
                        total_row = cells
                        break
                if not total_row:
                    continue

                def col(name):
                    if name in headers and headers.index(name) < len(total_row):
                        return total_row[headers.index(name)].get_text(strip=True)
                    return None

                
                if "sh" in headers and "g" in headers and "a" in headers:
                    team_stats['shots']          = self._parse_number(col("sh"))
                    team_stats['goals']          = self._parse_number(col("g"))
                    team_stats['assists']        = self._parse_number(col("a"))
                    team_stats['shots_pct']      = self._parse_float(col("sh%"))
                    team_stats['shots_per_game'] = self._parse_float(col("shpg"))

                
                elif "ga" in headers and "sv" in headers:
                    team_stats['saves'] = self._parse_number(col("sv"))

                
                elif "yc" in headers and "ck" in headers:
                    team_stats['yellow_cards'] = self._parse_number(col("yc"))
                    team_stats['red_cards']    = self._parse_number(col("rc"))
                    team_stats['corner_kicks'] = self._parse_number(col("ck"))

            cursor.execute("""
                INSERT OR REPLACE INTO TeamStats VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                team_name, season,
                team_stats.get('goals'), None,
                team_stats.get('shots'), team_stats.get('shots_per_game'),
                team_stats.get('shots_pct'), None,  
                None,  
                team_stats.get('yellow_cards'), team_stats.get('red_cards'),
                team_stats.get('assists'), team_stats.get('saves'),
                None,  
                team_stats.get('corner_kicks'), None,  
                None, None, None  
            ))
            print(f"✓ Scraped team stats")
            conn.commit()
        except Exception as e:
            print(f"✗ Error scraping team stats: {e}")
        
    
        try:
            lineup_url = f"{base_url}?view=lineup&r=0&pos=sc"
            self.driver.get(lineup_url)
            time.sleep(3)
            self.dismiss_cookie_popup()

            soup = BeautifulSoup(self.driver.page_source, "html.parser")
            tables = soup.find_all("table")

            
            player_table = None
            for t in tables:
                thead = t.find("thead")
                if not thead:
                    continue
                headers = [th.get_text(strip=True).lower() for th in thead.find_all(["th", "td"])]
                if "name" in headers and "gp" in headers and "g" in headers and "a" in headers:
                    tbody = t.find("tbody")
                    if tbody and tbody.find("tr"):
                        player_table = t
                        break

            players_added = 0

            if player_table:
                tbody = player_table.find("tbody")
                for row in tbody.find_all("tr"):
                    cells = row.find_all(["td", "th"])
                    if len(cells) < 8:
                        continue

                    name_cell = cells[1]
                    name_link = name_cell.find("a")
                    player_name = name_link.text.strip() if name_link else name_cell.text.strip()
                    player_name = ' '.join(player_name.split())
                    if not player_name or len(player_name) < 2:
                        continue

                    pos  = cells[3].get_text(strip=True)
                    gp   = self._parse_number(cells[4].get_text(strip=True))
                    gs   = self._parse_number(cells[5].get_text(strip=True))
                    g    = self._parse_number(cells[6].get_text(strip=True))
                    a    = self._parse_number(cells[7].get_text(strip=True))
                    pts  = self._parse_number(cells[8].get_text(strip=True)) if len(cells) > 8 else None

                    if pos == "GK":
                        continue  
                    else:
                        cursor.execute("""
                            INSERT OR REPLACE INTO PlayerStats VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """, (
                            player_name, team_name, season,
                            gp, gs, None,  
                            g, a, pts,
                            None, None, None, None,  
                            None, None, None  
                        ))
                        players_added += 1

                conn.commit()

            print(f"✓ Scraped {players_added} offensive players")

        except Exception as e:
            print(f"✗ Error scraping scoring lineup: {e}")

        print(f"  (no goalkeeper stats available for {team_name})")
        
        conn.commit()
        conn.close()
        print()
    
    def _parse_number(self, value):
        try:
            return int(value.replace(',', ''))
        except:
            return None

    def _parse_float(self, value):
        try:
            return float(value)
        except:
            return None

    def _custom_url_year(self, season):
        """
        Muskingum and Ohio Northern put the year +1 in their URL paths.
        e.g. OAC season '2024-25' → URL year '2025-26'
        """
        start, end = season.split('-')
        start_year = int(start)
        end_year   = int('20' + end) if len(end) == 2 else int(end)
        return f"{start_year + 1}-{str(end_year + 1)[2:]}"
    
    def scrape_all_team_stats(self, season="2024-25"):
        # Standard Sidearm sites use the end year as a single number in the path
        end_year = int(season.split('-')[0]) + 1

        team_stats_urls = {
            "Baldwin Wallace": f"https://bwyellowjackets.com/sports/mens-soccer/stats/{end_year}",
            "Capital":         f"https://athletics.capital.edu/sports/mens-soccer/stats/{end_year}",
            "Heidelberg":      f"https://www.bergathletics.com/sports/mens-soccer/stats/{end_year}",
            "Marietta":        f"https://pioneers.marietta.edu/sports/mens-soccer/stats/{end_year}",
            "Mount Union":     f"https://athletics.mountunion.edu/sports/mens-soccer/stats/{end_year}",
            "Otterbein":       f"https://otterbeincardinals.com/sports/mens-soccer/stats/{end_year}",
            "Wilmington":      f"https://wilmingtonquakers.com/sports/mens-soccer/stats/{end_year}",
        }

        # Muskingum and Ohio Northern embed the year in the URL path (shifted +1)
        url_year = self._custom_url_year(season)
        custom_stats_urls = {
            "Ohio Northern": f"https://www.onusports.com/sports/msoc/{url_year}/teams/ohionorthern",
            "Muskingum":     f"https://www.fightingmuskies.com/sports/msoc/{url_year}/teams/muskingum",
        }
        
        # regular team scrapper
        for team_name, stats_url in team_stats_urls.items():
            try:
                self.scrape_team_stats_page(team_name, stats_url, season)
            except Exception as e:
                print(f"✗ Error scraping {team_name}: {e}\n")
                continue
        
        # custoom team scrapper 
        for team_name, base_url in custom_stats_urls.items():
            try:
                self.scrape_custom_stats_pages(team_name, base_url, season)
            except Exception as e:
                print(f"✗ Error scraping {team_name}: {e}\n")
                continue
        
        print(f"{'='*60}")
        print(f"✓✓✓ ALL TEAM STATISTICS SCRAPED")
        print(f"{'='*60}")
    
    def close(self):
        self.driver.quit()




if __name__ == "__main__":
    SEASONS = ["2024-25", "2023-24", "2022-23", "2021-22", "2020-21"]

    scraper = OACScraper()

    # Matches: scrape all seasons at once from the OAC calendar
    scraper.scrape_all_matches()

    # Standings, rosters, and stats: season by season
    for season in SEASONS:
        print(f"\n{'#'*60}")
        print(f"# SCRAPING SEASON: {season}")
        print(f"{'#'*60}\n")
        scraper.scrape_standings(season)
        scraper.scrape_all_rosters(season)
        scraper.scrape_all_team_stats(season)

    scraper.close()
    print("\n✓✓✓ All seasons scraped!")


