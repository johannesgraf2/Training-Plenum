import math
import unittest

from activity_preview import POINTS, ROUTE_POINTS, curve, preview, route_shape


def coordinates(path):
    return [tuple(map(float, pair.split(','))) for pair in path[1:].split(' ')]


class PreviewTests(unittest.TestCase):
    def test_calendar_profile_is_separate_from_the_effort_curve(self):
        points = [{'time': t, 'elevation': t - 10, 'power': 180} for t in range(120)]
        result = preview(points, 'ride')
        self.assertEqual(result['curve']['key'], 'power')
        self.assertEqual(len(result['elevationProfile']), POINTS)
        self.assertEqual(result['elevationProfile'][0], -9.5)
        self.assertEqual(result['elevationProfile'][-1], 108.5)

    def test_no_profile_from_missing_or_invalid_heights(self):
        points = [{'time': t, 'elevation': h, 'hr': 130} for t, h in enumerate([20, None, math.nan, True])]
        self.assertNotIn('elevationProfile', preview(points, 'run'))

    def test_a_pause_leaves_no_hole_in_the_curve(self):
        ride = [{'time': t, 'power': 100} for t in range(600)] + [{'time': 4200 + t, 'power': 300} for t in range(600)]
        result = curve(ride, 'ride')
        self.assertEqual(result['key'], 'power')
        self.assertEqual(len(result['values']), POINTS)
        self.assertEqual(result['values'][:29] + result['values'][31:], [100] * 29 + [300] * 29)

    def test_missing_readings_keep_the_last_value_and_zero_counts(self):
        points = [{'time': t, 'power': 200} for t in range(100)] + [{'time': 100 + t} for t in range(100)] + [{'time': 200 + t, 'power': 0} for t in range(100)]
        values = curve(points, 'ride')['values']
        self.assertEqual((values[0], values[30], values[-1]), (200, 200, 0))

    def test_the_curve_follows_the_sport_and_what_was_recorded(self):
        points = [{'time': t, 'power': 250, 'speed': 10 + t / 100, 'hr': 140} for t in range(120)]
        self.assertEqual(curve(points, 'ride')['key'], 'power')
        self.assertEqual(curve(points, 'run')['key'], 'speed')
        indoor = [{'time': t, 'speed': 0, 'hr': 140} for t in range(120)]
        self.assertEqual(curve(indoor, 'ride')['key'], 'hr')
        for nothing in ([], [{'time': 0, 'hr': 120}], [{'hr': 120}, {'hr': 130}], [{'time': 5}, {'time': 6}]):
            self.assertIsNone(curve(nothing, 'run'))

    def test_the_route_keeps_its_shape_and_stays_inside_the_box(self):
        # Twice as far east as north in metres, at a latitude where a degree of longitude is half as long.
        points = [{'lat': 60 + 0.01 * i / 500, 'lng': 9 + 0.04 * i / 500} for i in range(501)]
        path = coordinates(route_shape(points))
        self.assertLessEqual(len(path), ROUTE_POINTS + 1)
        self.assertTrue(all(0 <= value <= 100 for pair in path for value in pair))
        self.assertAlmostEqual(path[0][0], 0, delta=.2)
        self.assertAlmostEqual(path[-1][0], 100, delta=.2)
        self.assertAlmostEqual(path[0][1] - path[-1][1], 50, delta=.5)  # north is up

    def test_routes_across_the_date_line_stay_in_one_piece(self):
        path = coordinates(route_shape([{'lat': 0, 'lng': 179.99}, {'lat': 0, 'lng': 180}, {'lat': 0, 'lng': -179.99}]))
        self.assertEqual([round(x) for x, _ in path], [0, 50, 100])

    def test_no_route_without_a_moving_gps_track(self):
        for points in ([], [{'lat': 48, 'lng': 9}], [{'lat': 48, 'lng': 9}] * 5, [{'lat': None, 'lng': 9}, {'lat': 48}],
                       [{'lat': 95, 'lng': 9}, {'lat': 96, 'lng': 9}], [{'lat': math.nan, 'lng': 9}, {'lat': math.nan, 'lng': 10}]):
            self.assertIsNone(route_shape(points))
        self.assertEqual(preview([None, {'time': 0}], 'ride'), {'route': None, 'curve': None})


if __name__ == '__main__':
    unittest.main()
