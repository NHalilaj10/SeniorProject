# main.py - COMPLETE FINAL VERSION WITH ALL 9 TEAMS
from selenium import webdriver
from selenium.webdriver.common.by import By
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
        
        # Drop old tables if they exist
        cursor.execute("DROP TABLE IF EXISTS TeamStats")
        cursor.execute("DROP TABLE IF EXISTS PlayerStats")
        cursor.execute("DROP TABLE IF EXISTS GoalkeeperStats")
        cursor.execute("DROP TABLE IF EXISTS Players")
        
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
            CREATE TABLE Players (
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
            CREATE TABLE TeamStats (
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
            CREATE TABLE PlayerStats (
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
            CREATE TABLE GoalkeeperStats (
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
            
            # Hide the transcend consent manager
            try:
                self.driver.execute_script("""
                    var popup = document.getElementById('transcend-consent-manager');
                    if (popup) popup.style.display = 'none';
                """)
            except:
                pass
            
            # Try to click accept buttons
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
    
    def scrape_standings(self, season="2024-25"):
        """Scrape standings"""
        self.driver.get("https://oac.org/sports/msoc")
        time.sleep(2)
        
        html = self.driver.page_source
        soup = BeautifulSoup(html, "html.parser")
        
        teams = soup.find_all("td", attrs={"class": "c-standings__table-cell"})
        team_data = [value.text.strip() for value in teams]
        
        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()
        
        for i in range(0, len(team_data), 4):
            if i + 3 < len(team_data):
                cursor.execute("""
                    INSERT OR REPLACE INTO Standings 
                    VALUES (?, ?, ?, ?, ?, ?)
                """, (
                    season,
                    team_data[i],
                    team_data[i+1],
                    team_data[i+2],
                    team_data[i+3],
                    datetime.now().isoformat()
                ))
        
        conn.commit()
        conn.close()
        print(f"✓ Scraped standings for {season}")
    
    def scrape_all_matches(self, season="2024-25"):
        """Scrape all matches"""
        url = "https://oac.org/calendar.aspx?path=msoc"
        self.driver.get(url)
        
        print("Waiting for JavaScript to load games...")
        try:
            WebDriverWait(self.driver, 10).until(
                EC.presence_of_element_located((By.CLASS_NAME, "sidearm-calendar-list-group-list-game-team-title"))
            )
            time.sleep(2)
        except:
            print("Timeout waiting for games to load")
            return 0
        
        soup = BeautifulSoup(self.driver.page_source, "html.parser")
        
        games = soup.find_all("tr", class_="sidearm-calendar-list-group-list-game")
        print(f"Found {len(games)} games")
        
        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()
        
        matches_added = 0
        
        for idx, game in enumerate(games):
            try:
                date_cell = game.find("span", {"data-bind": lambda x: x and "formatDate" in x})
                date = date_cell.text.strip() if date_cell else "Unknown"
                
                team_title_divs = game.find_all("div", class_="sidearm-calendar-list-group-list-game-team-title-and-score")
                
                if len(team_title_divs) >= 2:
                    away_div = team_title_divs[0]
                    away_team_span = away_div.find("span", class_="sidearm-calendar-list-group-list-game-team-title")
                    
                    away_team = "Unknown"
                    if away_team_span:
                        away_team_link = away_team_span.find("a")
                        if away_team_link:
                            away_team = away_team_link.text.strip()
                        else:
                            away_team = away_team_span.text.strip().replace("(Away)", "").strip()
                    
                    home_div = team_title_divs[1]
                    home_team_span = home_div.find("span", class_="sidearm-calendar-list-group-list-game-team-title")
                    
                    home_team = "Unknown"
                    if home_team_span:
                        home_team_link = home_team_span.find("a")
                        if home_team_link:
                            home_team = home_team_link.text.strip()
                        else:
                            home_team = home_team_span.text.strip().replace("(Home)", "").strip()
                    
                    away_score = None
                    home_score = None
                    
                    away_score_span = away_div.find("span", class_="sidearm-calendar-list-group-list-game-team-score")
                    if away_score_span and away_score_span.text.strip():
                        try:
                            away_score = int(away_score_span.text.strip())
                        except:
                            pass
                    
                    home_score_span = home_div.find("span", class_="sidearm-calendar-list-group-list-game-team-score")
                    if home_score_span and home_score_span.text.strip():
                        try:
                            home_score = int(home_score_span.text.strip())
                        except:
                            pass
                    
                    box_score_link = None
                    links_cell = game.find("td", class_=lambda x: x and "game-links" in x)
                    if links_cell:
                        box_score_elem = links_cell.find("a", href=True)
                        if box_score_elem:
                            box_score_link = box_score_elem.get("href")
                            if not box_score_link.startswith("http"):
                                box_score_link = "https://oac.org" + box_score_link
                    
                    cursor.execute("""
                        INSERT OR REPLACE INTO Matches 
                        (season, date, home_team, away_team, home_score, away_score, match_url)
                        VALUES (?, ?, ?, ?, ?, ?, ?)
                    """, (season, date, home_team, away_team, home_score, away_score, box_score_link))
                    
                    matches_added += 1
                    
            except Exception as e:
                continue
        
        conn.commit()
        conn.close()
        print(f"✓ Scraped {matches_added} matches for {season}\n")
        return matches_added
    
    def scrape_team_roster(self, team_name, roster_url, season="2024-25"):
        """Scrape team roster to populate Players table (standard format)"""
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
                
                # Get position (extract just the abbreviation)
                position_elem = player.find("div", class_="sidearm-roster-player-position")
                if position_elem:
                    position_text = position_elem.text.strip()
                    # Position is usually the last line, take last word or abbreviation
                    lines = [line.strip() for line in position_text.split('\n') if line.strip()]
                    position = None
                    # Try to find the abbreviation (usually 1-3 uppercase letters)
                    for line in reversed(lines):
                        if len(line) <= 3 and line.isupper():
                            position = line
                            break
                    if not position and lines:
                        # If no abbreviation found, take first word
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
                # Find cells by data-field attribute
                number_cell = row.find("td", {"data-field": "number"})
                name_cell = row.find("th", {"data-field": lambda x: x and "first_name" in x})
                position_cell = row.find("td", {"data-field": "position"})
                year_cell = row.find("td", {"data-field": "year"})
                hometown_cell = row.find("td", {"data-field": lambda x: x and "hometown" in x})
                
                # Extract number
                number = number_cell.text.strip() if number_cell else None
                
                # Extract player name from <a> tag
                if name_cell:
                    name_link = name_cell.find("a")
                    if name_link:
                        player_name = name_link.text.strip()
                        player_name = ' '.join(player_name.split())
                    else:
                        continue
                else:
                    continue
                
                # Skip if no real name
                if not player_name or len(player_name) < 2:
                    continue
                
                # Extract position - get non-label span
                position = None
                if position_cell:
                    spans = position_cell.find_all("span")
                    for span in spans:
                        # Skip label spans
                        if 'label' not in span.get('class', []):
                            pos_text = span.text.strip()
                            if pos_text and pos_text != '':
                                position = pos_text
                                break
                
                # Extract year - get non-label span  
                year = None
                if year_cell:
                    spans = year_cell.find_all("span")
                    for span in spans:
                        if 'label' not in span.get('class', []):
                            year_text = span.text.strip()
                            if year_text and year_text != '':
                                year = year_text
                                break
                
                # Extract hometown - get non-label span
                hometown = None
                if hometown_cell:
                    spans = hometown_cell.find_all("span")
                    for span in spans:
                        if 'label' not in span.get('class', []):
                            ht_text = span.text.strip()
                            if ht_text and ht_text != '':
                                hometown = ht_text
                                break
                
                # Insert into database
                cursor.execute("""
                    INSERT OR REPLACE INTO Players 
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    player_name, team_name, season, number,
                    position, year, None, hometown, None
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
        team_roster_urls = {
            "Baldwin Wallace": "https://bwyellowjackets.com/sports/mens-soccer/roster",
            "Capital": "https://athletics.capital.edu/sports/mens-soccer/roster",
            "Heidelberg": "https://www.bergathletics.com/sports/mens-soccer/roster",
            "Marietta": "https://pioneers.marietta.edu/sports/mens-soccer/roster",
            "Mount Union": "https://athletics.mountunion.edu/sports/mens-soccer/roster",
            "Otterbein": "https://otterbeincardinals.com/sports/mens-soccer/roster",
            "Wilmington": "https://wilmingtonquakers.com/sports/mens-soccer/roster",
        }
        
        # Teams with table-based rosters
        table_roster_urls = {
            "Muskingum": "https://fightingmuskies.com/sports/msoc/2025-26/roster",
            "Ohio Northern": "https://www.onusports.com/sports/msoc/2025-26/roster",
        }
        
        total_players = 0
        
        # Scrape standard format teams
        for team_name, roster_url in team_roster_urls.items():
            try:
                count = self.scrape_team_roster(team_name, roster_url, season)
                total_players += count
            except Exception as e:
                print(f"✗ Error scraping {team_name} roster: {e}\n")
                continue
        
        # Scrape table format teams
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
        
        # STEP 2: Click INDIVIDUAL tab and scrape OFFENSIVE stats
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
        
        # STEP 3: Scrape GOALKEEPING (TABLE 2)
        try:
            soup = BeautifulSoup(self.driver.page_source, "html.parser")
            
            # Get ALL tables, goalkeepers is table index 2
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
                            
                            # Fix: Clean player name (same as offensive)
                            player_name_raw = cells[1].text.strip()
                            player_name = player_name_raw.split('\n')[0].strip()
                            if player_name.startswith(jersey):
                                player_name = player_name[len(jersey):].strip()
                            
                            if not player_name or player_name.lower() in ['total', 'totals', 'opponents', 'team']:
                                continue
                            
                            gp = self._parse_number(cells[2].text.strip())
                            gs = self._parse_number(cells[3].text.strip())
                            
                            # Fix: Parse minutes (could be in format like "122:59" or "360:00")
                            minutes_text = cells[4].text.strip()
                            if ':' in minutes_text:
                                # Convert MM:SS to decimal minutes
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
        """
        Scrape stats for teams with custom URL format (Ohio Northern, Muskingum)
        base_url example: "https://www.onusports.com/sports/msoc/2025-26/teams/ohionorthern"
        """
        print(f"{'='*60}")
        print(f"Scraping statistics for {team_name} (custom format)...")
        print(f"{'='*60}")
        
        conn = sqlite3.connect(self.db_path)
        cursor = conn.cursor()
        
        # STEP 1: Scrape TEAM stats from view=profile
        try:
            team_url = f"{base_url}?view=profile"
            self.driver.get(team_url)
            time.sleep(3)
            self.dismiss_cookie_popup()
            
            soup = BeautifulSoup(self.driver.page_source, "html.parser")
            
            # Find the "Team Statistics" table
            tables = soup.find_all("table")
            team_stats = {}
            
            for table in tables:
                rows = table.find_all("tr")
                for row in rows:
                    cells = row.find_all("td")
                    if len(cells) >= 3:
                        stat_name = cells[0].text.strip().lower()
                        overall_value = cells[1].text.strip()
                        
                        if stat_name.startswith('games'):
                            pass  # We get games from player stats
                        elif stat_name.startswith('shots'):
                            team_stats['shots'] = self._parse_number(overall_value)
                        elif stat_name.startswith('goals scored'):
                            team_stats['goals'] = self._parse_number(overall_value)
                        elif stat_name.startswith('shot percentage'):
                            team_stats['shots_percentage'] = self._parse_float(overall_value)
                        elif stat_name.startswith('shots-per-game'):
                            team_stats['shots_per_game'] = self._parse_float(overall_value)
                        elif stat_name.startswith('shots on goal'):
                            team_stats['shots_on_goal'] = overall_value
                        elif stat_name.startswith('sog percentage'):
                            team_stats['shots_on_goal_percentage'] = self._parse_float(overall_value)
                        elif stat_name.startswith('assists'):
                            team_stats['assists'] = self._parse_number(overall_value)
                        elif stat_name.startswith('corner kicks'):
                            team_stats['corner_kicks'] = self._parse_number(overall_value)
                        elif stat_name.startswith('penalty kicks'):
                            team_stats['penalty_kicks'] = overall_value
                        elif stat_name.startswith('yellow cards'):
                            team_stats['yellow_cards'] = self._parse_number(overall_value)
                        elif stat_name.startswith('red cards'):
                            team_stats['red_cards'] = self._parse_number(overall_value)
            
            # Insert team stats
            cursor.execute("""
                INSERT OR REPLACE INTO TeamStats VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                team_name, season,
                team_stats.get('goals'), None,  # No goals_per_game in this format
                team_stats.get('shots'), team_stats.get('shots_per_game'),
                team_stats.get('shots_percentage'), team_stats.get('shots_on_goal'),
                team_stats.get('shots_on_goal_percentage'),
                team_stats.get('yellow_cards'), team_stats.get('red_cards'),
                team_stats.get('assists'), None,  # No saves in team stats
                None,  # No fouls
                team_stats.get('corner_kicks'), team_stats.get('penalty_kicks'),
                None, None, None  # No opponent stats
            ))
            print(f"✓ Scraped team stats")
            conn.commit()
        except Exception as e:
            print(f"✗ Error scraping team stats: {e}")
        
        # STEP 2: Scrape SCORING data (pos=scg)
        scoring_data = {}
        try:
            scoring_url = f"{base_url}?view=lineup&pos=scg"
            self.driver.get(scoring_url)
            time.sleep(3)
            self.dismiss_cookie_popup()
            
            soup = BeautifulSoup(self.driver.page_source, "html.parser")
            table = soup.find("table")
            
            if table:
                tbody = table.find("tbody")
                if tbody:
                    rows = tbody.find_all("tr")
                    
                    for row in rows:
                        cells = row.find_all("td")
                        if len(cells) >= 7:
                            # Get player name
                            name_cell = cells[1]
                            name_link = name_cell.find("a")
                            player_name = name_link.text.strip() if name_link else name_cell.text.strip()
                            player_name = ' '.join(player_name.split())
                            
                            # Get position
                            pos = cells[2].text.strip()
                            
                            # Skip goalkeepers (we'll get them from pos=gg)
                            if pos == "GK":
                                continue
                            
                            # Parse scoring stats
                            gp = self._parse_number(cells[3].text.strip())
                            gs = self._parse_number(cells[4].text.strip())
                            goals = self._parse_number(cells[5].text.strip())
                            assists = self._parse_number(cells[6].text.strip())
                            points = self._parse_number(cells[7].text.strip()) if len(cells) > 7 else None
                            
                            scoring_data[player_name] = {
                                'gp': gp,
                                'gs': gs,
                                'goals': goals,
                                'assists': assists,
                                'points': points
                            }
                    
                    print(f"✓ Scraped scoring data for {len(scoring_data)} players")
        except Exception as e:
            print(f"✗ Error scraping scoring data: {e}")
        
        # STEP 3: Scrape SHOOTING data (pos=shg) and merge with scoring
        try:
            shooting_url = f"{base_url}?view=lineup&pos=shg"
            self.driver.get(shooting_url)
            time.sleep(3)
            self.dismiss_cookie_popup()
            
            soup = BeautifulSoup(self.driver.page_source, "html.parser")
            table = soup.find("table")
            
            if table:
                tbody = table.find("tbody")
                if tbody:
                    rows = tbody.find_all("tr")
                    players_added = 0
                    
                    for row in rows:
                        cells = row.find_all("td")
                        if len(cells) >= 7:
                            # Get player name
                            name_cell = cells[1]
                            name_link = name_cell.find("a")
                            player_name = name_link.text.strip() if name_link else name_cell.text.strip()
                            player_name = ' '.join(player_name.split())
                            
                            # Get position
                            pos = cells[2].text.strip()
                            
                            # Skip goalkeepers
                            if pos == "GK":
                                continue
                            
                            # Skip if not in scoring data
                            if player_name not in scoring_data:
                                continue
                            
                            # Parse shooting stats
                            gp = self._parse_number(cells[3].text.strip())
                            shots = self._parse_number(cells[4].text.strip())
                            shot_pct = self._parse_float(cells[5].text.strip())
                            sog = self._parse_number(cells[6].text.strip())
                            sog_pct = self._parse_float(cells[7].text.strip()) if len(cells) > 7 else None
                            
                            # Merge with scoring data
                            scoring = scoring_data[player_name]
                            
                            # Insert into PlayerStats
                            cursor.execute("""
                                INSERT OR REPLACE INTO PlayerStats VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """, (
                                player_name, team_name, season,
                                scoring['gp'], scoring['gs'], None,  # No minutes in this format
                                scoring['goals'], scoring['assists'], scoring['points'],
                                shots, shot_pct, sog, sog_pct,
                                None, None, None  # No cards, game winners, or PKs
                            ))
                            players_added += 1
                    
                    print(f"✓ Scraped {players_added} offensive players")
                    conn.commit()
        except Exception as e:
            print(f"✗ Error scraping shooting data: {e}")
        
        # STEP 4: Scrape GOALKEEPER data (pos=gg)
        try:
            gk_url = f"{base_url}?view=lineup&pos=gg"
            self.driver.get(gk_url)
            time.sleep(3)
            self.dismiss_cookie_popup()
            
            soup = BeautifulSoup(self.driver.page_source, "html.parser")
            table = soup.find("table")
            
            if table:
                tbody = table.find("tbody")
                if tbody:
                    rows = tbody.find_all("tr")
                    gk_added = 0
                    
                    for row in rows:
                        cells = row.find_all("td")
                        if len(cells) >= 6:
                            # Get player name
                            name_cell = cells[1]
                            name_link = name_cell.find("a")
                            player_name = name_link.text.strip() if name_link else name_cell.text.strip()
                            player_name = ' '.join(player_name.split())
                            
                            # Parse GK stats
                            gp = self._parse_number(cells[3].text.strip())
                            gs = self._parse_number(cells[4].text.strip())
                            ga = self._parse_number(cells[5].text.strip())
                            gaa = self._parse_float(cells[6].text.strip())
                            saves = self._parse_number(cells[7].text.strip()) if len(cells) > 7 else None
                            
                            # Insert into GoalkeeperStats
                            cursor.execute("""
                                INSERT OR REPLACE INTO GoalkeeperStats VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """, (
                                player_name, team_name, season,
                                gp, gs, None,  # No minutes in this format
                                ga, gaa, saves, None,  # No save%
                                None, None, None,  # No W/L/T
                                None, None  # No shutouts or shots faced
                            ))
                            gk_added += 1
                    
                    print(f"✓ Scraped {gk_added} goalkeepers")
                    conn.commit()
        except Exception as e:
            print(f"✗ Error scraping goalkeeper data: {e}")
        
        conn.commit()
        conn.close()
        print()
    
    def _parse_number(self, value):
        """Parse string to integer"""
        try:
            return int(value.replace(',', ''))
        except:
            return None
    
    def _parse_float(self, value):
        """Parse string to float"""
        try:
            return float(value)
        except:
            return None
    
    def scrape_all_team_stats(self, season="2024-25"):
        """Scrape all team statistics pages"""
        # Standard format teams
        team_stats_urls = {
            "Baldwin Wallace": "https://bwyellowjackets.com/sports/mens-soccer/stats",
            "Capital": "https://athletics.capital.edu/sports/mens-soccer/stats",
            "Heidelberg": "https://www.bergathletics.com/sports/mens-soccer/stats",
            "Marietta": "https://pioneers.marietta.edu/sports/mens-soccer/stats",
            "Mount Union": "https://athletics.mountunion.edu/sports/mens-soccer/stats",
            "Otterbein": "https://otterbeincardinals.com/sports/mens-soccer/stats",
            "Wilmington": "https://wilmingtonquakers.com/sports/mens-soccer/stats",
        }
        
        # Custom format teams (Ohio Northern, Muskingum)
        custom_stats_urls = {
            "Ohio Northern": "https://www.onusports.com/sports/msoc/2024-25/teams/ohionorthern",
            "Muskingum": "https://www.fightingmuskies.com/sports/msoc/2024-25/teams/muskingum",
        }
        
        # Scrape standard teams
        for team_name, stats_url in team_stats_urls.items():
            try:
                self.scrape_team_stats_page(team_name, stats_url, season)
            except Exception as e:
                print(f"✗ Error scraping {team_name}: {e}\n")
                continue
        
        # Scrape custom format teams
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


#if __name__ == "__main__":
    #scraper = OACScraper()
    
    # Scrape standings and matches
    #scraper.scrape_standings("2024-25")
    #scraper.scrape_all_matches("2024-25")
    
    # Scrape rosters (player bio info)
    #scraper.scrape_all_rosters("2024-25")
    
    # Scrape all team statistics pages (stats only)
    #scraper.scrape_all_team_stats("2024-25")
    
    #scraper.close()
    #print("\n✓✓✓ All scraping complete!")

if __name__ == "__main__":
    scraper = OACScraper()
    scraper.scrape_team_roster_table("Muskingum", "https://fightingmuskies.com/sports/msoc/2025-26/roster", "2024-25")
    scraper.close()


